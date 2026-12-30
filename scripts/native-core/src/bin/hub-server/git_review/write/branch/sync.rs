use super::*;
pub(super) fn address(d:&str,n:&str,paired:bool)->Option<String>{
    if n.is_empty()||n.starts_with(['-','.'])||!n.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-.".contains(&b)){return None}
    let urls=git(d,&["remote","get-url","--all","--",n]).ok()?;
    let mut list=urls.lines();
    let url=list.next()?;
    if list.next().is_some(){return None}
    publish::remote::link(url,paired)?;
    Some(url.into())
}
pub(super) fn run(d:&str,q:&V,v:&V,paired:bool)->Result<()>{
    let pull=q["action"]=="pull";
    let name=if pull{
        if v["dirty"]==true||v["branch"]==""||v["occupied"]==true{return Err(INVALID_STATE)}
        text(&v["pullFrom"][0])
    }else{q["value"].as_str().unwrap_or("origin")};
    if !rows(v,"remotes").iter().any(|b|b==name)||address(d,name,paired).is_none(){return Err(INVALID)}
    let dest=if pull{text(&v["pullFrom"][1])}else{"*"};
    let arg=format!("+refs/heads/{dest}:refs/remotes/{name}/{dest}");
    git(d,&["-c","protocol.ext.allow=never","-c","http.lowSpeedLimit=20","-c","http.lowSpeedTime=25",
        "fetch","--quiet","--no-tags","--no-prune","--no-recurse-submodules","--no-write-fetch-head","--refmap=","--",name,&arg])
        .map_err(|_|(StatusCode::UNPROCESSABLE_ENTITY,"원격 가져오기에 실패했습니다. 연결 및 인증 상태를 확인하세요."))?;
    if pull{
        let remote=format!("refs/remotes/{name}/{}",text(&v["pullFrom"][1]));
        let branch=format!("refs/heads/{}",text(&v["branch"]));
        if git(d,&["symbolic-ref","HEAD"])?.trim()!=branch||git(d,&["rev-parse","HEAD"])?.trim()!=v["head"]||
           !git(d,&["status","--porcelain","-z"])?.is_empty(){return Err(STALE)}
        git(d,&["merge","--ff-only","--no-autostash",&remote])
            .map_err(|_|(StatusCode::CONFLICT,"빠른 병합이 불가능합니다. 브랜치 이력을 확인하세요."))?;
    }
    Ok(())
}
