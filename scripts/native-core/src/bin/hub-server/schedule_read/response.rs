use super::*;
pub fn get(data:&V,id:Option<&str>,query:Option<Params>,local:bool)->Option<Reply>{
    let items=data["schedules"].as_array()?;
    let runs=data["runs"].as_array()?;
    let pending=runs.iter().find(|r|r["status"]=="interrupted"&&r["reason"]=="WORKER_UNCERTAIN"&&r["nativeDelivery"]==true);
    let seq=&data["seq"];
    let mut body=if let Some(id)=id{
        let Some(item)=items.iter().find(|s|s["id"]==id)else{
            return Some((StatusCode::NOT_FOUND,Json(json!({"code":"SCHEDULE_MISSING","error":"Schedule not found"}))))
        };
        if let Some(q)=query{
            let selected=runs.iter().filter(|r|r["scheduleId"]==id);
            match history::page(selected,q.get("limit").map(String::as_str),q.get("before").map(String::as_str),local){
                Ok(mut page)=>{
                    if local&&!q.contains_key("before"){
                        if let Some(r)=pending.filter(|r|r["scheduleId"]==id){
                            page["confirmation"]=view::run(r,true);
                        }
                        let actions:Vec<_>=item["stateHistory"].as_array().into_iter().flatten().take(20)
                            .filter(|r|matches!(r["action"].as_str(),Some("hold"|"release"|"pause"|"resume"))&&
                                r["at"].as_str().is_some_and(|v|chrono::DateTime::parse_from_rfc3339(v).is_ok()))
                            .map(|r|json!({"action":r["action"],"at":r["at"]})).collect();
                        if !actions.is_empty(){page["stateHistory"]=actions.into()}
                    }
                    page
                },Err(code)=>{
                    let msg=if code=="INVALID_LIMIT"{"Limit must be 1 to 100"}else{"Invalid run history cursor"};
                    return Some((StatusCode::BAD_REQUEST,Json(json!({"code":code,"error":msg}))))
                }
            }
        }else{json!({"item":view::item(item,local)})}
    }else{
        let mut latest:HashMap<&str,&V>=HashMap::new();
        for r in runs{
            let entry=latest.entry(r["scheduleId"].as_str()?).or_insert(r);
            if history::key(r)>history::key(entry){*entry=r}
        }
        let list:Vec<_>=items.iter().filter(|s|s["state"]!="archived").map(|s|{
            let mut item=view::item(s,local);
            if pending.is_some_and(|r|r["scheduleId"]==s["id"]){item["confirmationRequired"]=true.into()}
            item["lastRun"]=latest.get(s["id"].as_str().unwrap_or_default())
                .map_or(V::Null,|r|view::run(r,local));
            item
        }).collect();
        let caps=if local{json!({"cli":[],"readOnly":false,"draftsOnly":false,"liveSessionsOnly":true,
            "overlapModes":["skip"],"automaticVerification":false,"sessionTargets":"live"})}
            else{json!({"cli":capabilities::remote(),"readOnly":true})};
        json!({"items":list,"capabilities":caps})
    };
    if local&&body["items"].is_array(){
        retry::mark(&mut body,id.is_none(),items,runs);
        outputs::attach(&mut body,runs,id.is_none())
    }
    body["seq"]=seq.clone();
    Some((StatusCode::OK,Json(body)))
}
