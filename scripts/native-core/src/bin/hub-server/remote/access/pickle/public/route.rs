use super::*;
pub(super) fn run(h:Hub,m:&Method,op:&str,root:&str,b:&V,raw:bool,args:HashMap<String,String>)->Result<Response>{
    if op=="android"||op.starts_with("android/"){
        let name=op.trim_start_matches("android").trim_start_matches('/');
        return tokio::runtime::Handle::current().block_on(android::route(&h,m,name,&args,b,Some(root)))
    }
    if op.starts_with("handoff"){return Ok(respond(share::handoff::route(&h,m,op,b,false)))}
    if op=="sessions"||op.starts_with("s/")||op.starts_with("sessions/"){
        return share::route(&h,m,op,b,&args)
    }
    let get=m==Method::GET||m==Method::HEAD;
    if get&&matches!(op,""|"tasks"|"index.html"){
        let all=args.get("all").is_some_and(|v|v=="1");
        let (db,seconds)=tasks::visit(if op=="tasks"{"json"}else{"html"},root,all)?;
        let items=rows(&db["items"]);
        if op!="tasks"&&!raw{return Ok(page::inbox(root,items))}
        let tasks:Vec<_>=items.iter().filter(|t|all||tasks::due(t)).map(tasks::view).collect();
        return Ok(respond(Ok(json!({"next_poll_seconds":seconds,"tasks":tasks,"guide":format!("{root}/llms.txt"),
            "files":format!("{root}/files"),"upload":format!("{root}/upload"),"reply":format!("{root}/t/<id>/reply")}))))
    }
    if get&&matches!(op,"llms.txt"|"guide.txt"|"README.md"){
        let (_,seconds)=tasks::visit("guide",root,false)?;
        return Ok(([( "cache-control","no-store"),("referrer-policy","no-referrer")],
            format!("GET tasks or tasks?all=1. Poll every {seconds} seconds. POST new or t/<id>/reply with JSON text and optional status doing, done or blocked. Never forward your access URL.")).into_response())
    }
    let item=match op.split('/').collect::<Vec<_>>().as_slice(){
        ["new"] if !get=>tasks::change(&h,"new",b)?,
        ["t",id] if get=>{
            let db=tasks::get()?;
            let t=tasks::find(&db,id)?;
            return Ok(if raw{respond(Ok(tasks::view(t)))}else{page::thread(root,t)})
        }
        ["t",id,"reply"] if !get=>{
            let mut body=b.clone();
            if !body.is_object(){return Err(INVALID)}
            body["id"]=(*id).into();
            tasks::change(&h,"reply",&body)?
        }
        _=>return Err(ABSENT),
    };
    if raw{return Ok(respond(Ok(json!({"ok":true,"status":item["status"],"id":item["id"]}))))}
    let dst=format!("{root}/t/{}",text(&item["id"]));
    Ok((Code::SEE_OTHER,[("location",dst.as_str()),("referrer-policy","no-referrer"),("cache-control","no-store")]).into_response())
}
