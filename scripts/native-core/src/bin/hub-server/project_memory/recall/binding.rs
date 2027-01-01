use super::*;
use turns::Source;

fn scalar(v:&V)->String{v.as_str().map(str::to_owned).unwrap_or_else(||v.to_string())}
pub(super) async fn term(h:&Hub,b:&V)->Option<V>{
    let (rows,_)=h.host.display_snapshot(&h.auth.token,false).await.ok()?;
    rows.into_iter().find(|t|
        scalar(&t["id"])==scalar(&b["id"])&&t["startedAt"].is_u64()&&
        scalar(&t["startedAt"])==scalar(&b["expectedStartedAt"])&&
        t["exited"].is_null()&&t["hibernation"]!=true&&t["projectTask"].is_null()&&
        matches!(t["agent"].as_str(),Some("codex"|"claude"|"agy")))
}
pub(in crate::project_memory) fn source(sid:&str,t:&V)->Option<(Source,PathBuf)>{
    if !history::files::valid(sid)||!auto::visible(sid){return None}
    let src=history::catalog::current(sid)?;
    if !matches!(src.agent,"codex"|"claude"|"agy")||t["agent"]!=src.agent||t["sessionId"]!=sid{return None}
    let info=history::catalog::preview(&src)?;
    if info.auto{return None}
    let cwd=store::session_path(text(&t["cwd"]))?;
    if !info.cwd.is_empty()&&store::folder(&store::session_path(&info.cwd)?)!=store::folder(&cwd){return None}
    Some((src,cwd))
}
pub(in crate::project_memory) fn interactive(t:&V)->bool{
    t["appId"].is_null()&&t["projectTask"].is_null()&&
        ["operator","remoteRun","projectMerge","research","appSession"].iter()
            .all(|k|t[*k].is_null()||t[*k]==false)
}
pub(super) fn first(h:Hub,t:V,b:V,root:Option<PathBuf>,prompt:String,at:i64){
    let req=json!({"id":t["id"],"expectedStartedAt":t["startedAt"]});
    tokio::spawn(async move{
        for delay in [2,4,8,16,32]{
            tokio::time::sleep(Duration::from_secs(delay)).await;
            if h.stopping.load(std::sync::atomic::Ordering::Relaxed){return}
            let Some(now)=term(&h,&req).await else{return};
            if now["agent"]!=t["agent"]||now["cwd"]!=t["cwd"]{return}
            if !now["sessionId"].is_string(){continue}
            let learn=interactive(&t)&&interactive(&now);
            let ready=tokio::task::spawn_blocking(move||source(text(&now["sessionId"]),&now)).await;
            let Ok(Some((src,_)))=ready else{continue};
            watch::start(h,src,0,b,root,&prompt,at,learn);
            break
        }
    });
}
