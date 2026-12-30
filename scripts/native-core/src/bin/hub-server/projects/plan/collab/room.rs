use super::*;
mod route;
mod source;
const FILE:&str="data/project-collab.json";
pub(super) async fn request(h:&Hub,id:&str,method:&str,tail:&[&str],body:V,remote:bool)->Result<V>{
    let args=tail.iter().map(|s|s.to_string()).collect::<Vec<_>>();
    let terms=if matches!(tail.first().copied(),Some("events"|"visualization"|"reviews"|"threads")){
        vec![]
    }else{h.host.display(&h.auth.token).await.map_err(|_|storage())?.0};
    let id=id.to_owned();
    let method=method.to_owned();
    let copy=h.clone();
    tokio::task::spawn_blocking(move||{
        let tail=args.iter().map(String::as_str).collect::<Vec<_>>();
        let mut result=execute(&copy,&id,&method,&tail,&body,&terms,remote)?;
        tidy(&mut result,&copy.auth.token);
        Ok(result)
    }).await.map_err(|_|storage())?
}
fn tidy(value:&mut V,token:&str){
    match value{
        V::Array(list)=>for r in list{tidy(r,token)},
        V::Object(row)=>for r in row.values_mut(){tidy(r,token)},
        V::String(s)=>*s=clean(s,token),
        _=>{}
    }
}
fn execute(h:&Hub,id:&str,method:&str,tail:&[&str],body:&V,terms:&[V],remote:bool)->Result<V>{
    static LOCK:Mutex<()>=Mutex::new(());
    let _lock=LOCK.lock().map_err(|_|storage())?;
    let _guard=sessions::WRITE.read().map_err(|_|storage())?;
    let all=store::read().ok_or_else(storage)?;
    let p=all.iter().find(|p|p["id"]==id).ok_or_else(missing)?;
    let file=File::open(FILE).map_err(|_|storage())?;
    let mut data=file.read().map_err(|_|storage())?.unwrap_or_else(||json!({"version":1,"projects":{}}));
    if data["version"]!=1||!data["projects"].is_object(){return Err(storage())}
    let people=members::load(p,&all,&data["projects"],terms)?;
    let b=&mut data["projects"][id];
    route::init(b)?;
    let project=source::context(p)?;
    let mut c=Room{p:&project,b,terms,people,remote,at:now()};
    let expired=threads::expire(&mut c)?;
    let (changed,wait)=if method=="RESERVE"{wake::update(&mut c)?}else{(false,false)};
    let mut out=route::run(&mut c,method,tail,body)?;
    let reserved=method=="RESERVE"&&!out["row"].is_object()&&wake::recovery::reserve(&mut c,&mut out)?;
    if wait{out["wait"]=json!(true)}
    if expired||changed||reserved||method=="RESERVE"&&out["row"].is_object()||!matches!(method,"GET"|"CHECK"|"RESERVE"){
        file.save(&data).map_err(|_|busy())?;
        crate::history::policy::invalidate(FILE);
        crate::events::publish(&h.bus,"project-collab",&json!({"projectId":id,"kind":tail.first()}));
    }
    Ok(out)
}
