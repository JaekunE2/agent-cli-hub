use super::*;

pub(super) async fn list(State(h):State<Hub>,Query(q):Query<Params>)->Reply{
    reply(task(move||read(&q,h.port==7777)).await)
}
pub(in crate::plugins) fn read(q:&Params,main:bool)->Result<V>{
    let cfg=config()?;
    let want:Vec<_>=q.get("status").map_or("",String::as_str).split(',').filter(|s|!s.is_empty()).collect();
    if want.iter().any(|s|!STATES.contains(s)){return Err(BAD)}
    let (_,db)=load()?;
    count(&db);
    let items=rows(&db["items"]).iter().rev().filter(|it|want.is_empty()||want.contains(&text(&it["status"]))).collect::<Vec<_>>();
    Ok(json!({"items":items,"main":main,"maxText":limit(&cfg),"types":TYPES,"statuses":STATES,"github":if main{github::info(&cfg,&db)}else{V::Null}}))
}

pub(super) async fn one(Path((op,id)):Path<(String,String)>)->Reply{
    reply(task(move||{
        config()?;
        let (_,db)=load()?;
        let row=&db["items"][locate(&db,&id)?];
        match op.as_str(){
            "show"=>Ok(json!({"item":row})),
            "prompt"=>Ok(json!({"id":row["id"],"prompt":record::render(row)})),
            _=>Err(UNKNOWN)
        }
    }).await)
}
pub(super) async fn edit(State(h):State<Hub>,headers:HeaderMap,Path(op):Path<String>,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return reply(Err(DENIED))}
    if !b.is_object(){return reply(Err(BAD))}
    if matches!(op.as_str(),"dispatch"|"sync"){
        if h.port!=7777{return reply(Err(DENIED))}
        if op=="sync"{return reply(tokio::spawn(github::run(h,true)).await.unwrap_or(Err(IO)))}
        return reply(tokio::spawn(dispatch::run(h,b)).await.unwrap_or(Err(IO)))
    }
    reply(task(move||{
        let _guard=WRITE.lock().map_err(|_|IO)?;
        let cfg=config()?;
        let (file,mut db)=load()?;
        let row=match op.as_str(){
            "add"=>record::add(&mut db,&b,&cfg)?,
            "update"=>{
                let i=locate(&db,text(&b["id"]))?;
                record::update(&mut db["items"][i],&b)?
            },
            _=>return Err(UNKNOWN)
        };
        save(&h,&file,&db)?;
        if h.port==7777&&row["gh"].is_object()&&op=="update"&&!text(&b["status"]).is_empty(){
            tokio::spawn(github::submit(h,row.clone(),clean(&b["note"],4000)));
        }
        Ok(json!({"ok":true,"item":row}))
    }).await)
}
