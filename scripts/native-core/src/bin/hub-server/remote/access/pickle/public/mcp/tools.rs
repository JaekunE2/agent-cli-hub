use super::*;
mod sessions;
pub(super) fn all()->Vec<V>{
    let mut tools=vec![];
    for (name,description,keys,required) in [
        ("list_tasks","List waiting tasks, or all tasks when all is true.","all",""),
        ("get_task","Open a task and its replies.","id","id"),
        ("new_message","Open a question for the user.","title text status","text"),
        ("reply_task","Add an update to an active task.","id text status","id"),
        ("list_files","List files shared with this inbox.","",""),
        ("upload_file","Share base64 file bytes with the user.","name data task note","name data"),
        ("get_file","Read an inbox attachment. Set data=false for metadata.","id data","id"),
    ]{
        let mut properties=json!({});
        for k in keys.split_whitespace(){
            properties[k]=match k{
                "status"=>json!({"type":"string","enum":["doing","done","blocked"]}),
                "all"=>json!({"type":"boolean"}),
                "data" if name=="get_file"=>json!({"type":"boolean"}),
                _=>json!({"type":"string"}),
            }
        }
        let need:Vec<_>=required.split_whitespace().collect();
        tools.push(json!({"name":name,"description":description,"inputSchema":{"type":"object","properties":properties,"required":need}}))
    }
    sessions::extend(&mut tools);
    tools
}
pub(super) fn run(h:&Hub,base:&str,name:&str,a:&V)->Result<V>{
    match name{
        "list_tasks"=>{
            let all=a["all"]==true;
            let (db,seconds)=tasks::visit("mcp",base,all)?;
            let tasks:Vec<_>=rows(&db["items"]).iter().filter(|v|all||tasks::due(v)).map(|item|{
                let mut v=tasks::view(item);
                v["files"]=files::list(Some(base),Some(item)).unwrap_or_default().into();
                v
            }).collect();
            Ok(json!({"next_poll_seconds":seconds,"tasks":tasks}))
        }
        "get_task"=>{
            let db=tasks::get()?;
            let item=tasks::find(&db,text(&a["id"]))?;
            let mut v=tasks::view(item);
            v["files"]=files::list(Some(base),Some(item))?.into();
            Ok(v)
        }
        "new_message"|"reply_task"=>{
            let it=tasks::change(h,if name=="new_message"{"new"}else{"reply"},a)?;
            Ok(json!({"ok":true,"id":it["id"],"status":it["status"]}))
        }
        "list_files"=>Ok(json!({"files":files::list(Some(base),None)?})),
        "upload_file"=>{
            let data=STANDARD.decode(a["data"].as_str().ok_or(INVALID)?).map_err(|_|INVALID)?;
            files::store(h,a,&data,Some(base))
        }
        "get_file"=>files::one(a,base),
        "handoff_to_gpt"=>share::handoff::run(h,"new",a,false),
        "get_handoff"=>share::handoff::run(h,if a["id"].is_string(){"get"}else{"list"},a,false),
        _=>share::run(h,name,a),
    }
}
