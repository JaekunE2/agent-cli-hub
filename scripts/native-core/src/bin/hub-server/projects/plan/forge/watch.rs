use super::*;
mod store;
mod configure;
mod owner;
mod tick;
mod review;
use store::Kind;
pub(super) use review::reviews;
pub(crate) use tick::start_forge;

fn identity(t:&Target)->(Kind,V){
    if t.project.is_object(){
        (Kind::Project,json!({"id":t.project["id"],"taskId":t.task["id"]}))
    }else{(Kind::Session,json!({"key":t.cwd.to_lowercase()}))}
}
fn view(row:&V)->V{
    if row.is_null()||!oid(&row["commit"]){return V::Null}
    let mut v=crate::projects::view::pick(row,"state commit termId updatedAt");
    if v["state"]=="claimed"{v["state"]=json!("uncertain")}
    v
}
fn active(t:&Target)->bool{
    ["pausedAt","archivedAt"].into_iter().all(|k|t.project[k].as_u64().unwrap_or_default()==0)
}
fn eligible(t:&Target)->bool{
    !t.project.is_object()||active(t)&&!text(&t.task["worktreePath"]).is_empty()&&
        !matches!(text(&t.task["stage"]),"merge"|"review")
}
pub(super) async fn attach(t:&Target,out:&mut V,remote:bool)->Result<()>{
    let (kind,key)=identity(t);
    let old=kind.get(&key).await.map_err(error)?;
    out["watch"]=view(&old);
    out["canWatch"]=json!(!remote&&(eligible(t)||old["state"]=="watching"));
    Ok(())
}
pub(super) async fn save(State(h):State<Hub>,OriginalUri(uri):OriginalUri,headers:HeaderMap,
    Query(q):Query<Params>,Json(input):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return deny()}
    let pj=uri.path().starts_with("/api/projects/");
    if !input["enabled"].is_boolean()||pj&&q.get("task").is_none_or(String::is_empty){return bad()}
    let query=if pj{json!(q)}else{input.clone()};
    match configure::set(&h,pj,&query,&input).await{
        Ok(v)=>ok(json!({"ok":true,"watch":view(&v)})),Err(e)=>e
    }
}
