use super::*;
use crate::projects::details::verification;
pub(in crate::projects) fn read(op:&str,p:&V,link:&V,q:&Params,relay:bool,token:&str)->Result<V>{
    if op=="file-snapshots"{
        if relay{return Err(deny())}
        let r=json!({"id":q.get("run"),"phase":q.get("phase")});
        let (dir,_)=run_folder(&root()?,p,&r)?;
        let index=copy::scan(&files::absolute(&dir).map_err(|_|invalid())?)?;
        let files=index.iter().filter_map(|(path,m)|(!m.0).then_some(path)).collect::<Vec<_>>();
        return Ok(json!({"files":files}))
    }
    let num=q.get("version").ok_or_else(invalid)?;
    paths::number(num)?;
    let prior=&link["versionResults"][num];
    if op=="version-results"{return Ok(json!({"results":results::view(p,prior,token)}))}
    let v=rows(&p["versions"]).iter().find(|v|v["number"]==*num&&text(&v["snapshotId"]).is_empty()&&
        !text(&v["baseCommit"]).is_empty()).ok_or_else(||fail(StatusCode::NOT_FOUND,"버전의 시작 커밋이 없습니다."))?;
    let mut state=repository::summary(p,v)?;
    let mut tasks=vec![];
    for t in rows(&p["tasks"]).iter().filter(|t|t["version"]==*num){
        let mut item=view::pick(t,"id title stage reviewStatus");
        item["verification"]=verification::load(p,t,true).map_or(json!("unknown"),|v|v["behavior"].clone());
        tasks.push(item)
    }
    state["tasks"]=V::Array(tasks);
    if !text(&v["completedCommit"]).is_empty(){state["savedResults"]=results::view(p,prior,token)}
    Ok(state)
}
