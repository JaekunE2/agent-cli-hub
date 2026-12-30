use super::*;
async fn fetch(c:&V,name:&str)->Option<Vec<V>>{
    let url=format!("{}?channel={name}",adapter::url(c,"posts")?);
    let mut v=remote::fetch(url,None).await?;
    if v["ok"]==false{return None}
    let mut posts=v["posts"].as_array_mut()?.drain(..).filter(|p|id(&p["id"])&&
        (p["channel"].is_null()||p["channel"]==name)).take(1000).collect::<Vec<_>>();
    for p in &mut posts{
        p["channel"]=json!(name);
    }
    Some(posts)
}
pub(super) async fn update(h:&crate::Hub,c:&V,d:&mut V)->Result<(),Fail>{
    let (issues,notes)=tokio::join!(fetch(c,"env-issues"),fetch(c,"agent-lounge"));
    let mut posts=issues.ok_or_else(network)?;
    posts.extend(notes.ok_or_else(network)?);
    let me=&c["hubId"];
    for k in ["issues","inbox"]{
        for r in d[k].as_array_mut().unwrap(){
            let key=text(&r["id"]);
            if key.is_empty(){continue}
            let Some(p)=posts.iter().find(|p|p["id"]==r["postId"]||k=="issues"&&r["postId"].is_null()
                &&p["author"]["hubId"]==*me&&text(&p["body"]).contains(key))else{continue};
            if k=="issues"{
                let confirmed=rows(&p["replies"]).iter().any(|m|m["hubId"]==*me&&text(&m["body"]).contains(key));
                r["postId"]=p["id"].clone();
                if confirmed{r["replied"]=json!(true)}
                if r["recoveredAt"].is_null()||r["replied"]==true{r["uncertain"]=json!(false)}
            }
            if k=="inbox"&&p["status"]=="open"&&p["replies"].is_array()&&r["pendingReply"].is_string(){
                let stage=text(&r["pendingReply"]).to_owned();
                let tag=format!("{:.12}/{stage}",text(&r["id"]));
                if rows(&p["replies"]).iter().any(|m|m["hubId"]==*me&&text(&m["body"]).ends_with(&tag)){
                    follow::confirmed(r,&stage)
                }else{
                    let missing=r["missing"].as_u64().unwrap_or(0).saturating_add(1);
                    r["missing"]=json!(missing);
                    if missing>=2&&r["attempts"].as_u64().unwrap_or(0)<3{r.as_object_mut().unwrap().remove("pendingReply");}
                }
            }
            if p["status"]=="resolved"{
                r["resolved"]=json!(true);
                r["unread"]=json!(false);
            }else if p["status"]=="open"&&r["resolved"]==true{
                r.as_object_mut().unwrap().remove("resolved");
                r["unread"]=json!(r["recoveredAt"].is_null()&&r["type"]!="reply");
            }
        }
    }
    let open=posts.iter().filter(|p|p["status"]=="open").map(|p|text(&p["id"]).to_owned()).collect::<std::collections::HashSet<_>>();
    inbox::collect(d,posts,me);
    let o=d["options"].clone();
    let pid=text(&o["project"]);
    if o["receive"]==true&&!pid.is_empty(){
        for r in d["inbox"].as_array_mut().unwrap(){
            let at=r["at"].as_i64().unwrap_or_default();
            if r["type"]=="request"&&r["card"].is_null()&&open.contains(text(&r["postId"]))&&
                at>=o["acceptFrom"].as_i64().unwrap_or(i64::MAX)&&at<=crate::usage::millis() as i64{
                cards::link(h,r,pid).await?;
            }
        }
    }
    d["lastSync"]=json!(crate::usage::millis());
    d["error"]=json!("");
    Ok(())
}
