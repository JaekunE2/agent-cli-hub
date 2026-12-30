use super::*;
mod worktree;
pub(in crate::projects) use worktree::identity;
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/projects/git",get(local))
        .route("/api/projects/worktree-status",get(worktree::status))
}
async fn local(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return deny()}
    inspect(h,json!(q),false).await
}
pub(crate) async fn inspect(h:Hub,q:V,remote:bool)->Reply{
    if !text(&q["file"]).is_empty(){
        return crate::git_review::serve(h,"/api/git/diff",q,remote,false).await
    }
    let mut src=q;
    src["summary"]=json!("1");
    let git=|op|crate::git_review::serve(h.clone(),op,src.clone(),remote,false);
    let ((code,Json(mut state)),(status,Json(history)))=tokio::join!(git("/api/git/review"),git("/api/git/history"));
    if !code.is_success()||state["ok"]!=true{return (code,Json(state))}
    if status.is_success()&&history["root"]==state["root"]{
        for k in ["branches","commits","more","mermaid"]{state[k]=history[k].clone()}
    }
    if !remote{
        let path=text(&state["root"]).to_string();
        if let Ok(Some(trees))=tokio::task::spawn_blocking(move||crate::git_review::worktrees(&path)).await{
            state["worktrees"]=V::Array(trees)
        }
    }
    ok(state)
}
