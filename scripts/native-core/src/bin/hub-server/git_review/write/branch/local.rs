use super::*;
pub(super) fn run(d:&str,q:&V,v:&V)->Result<()>{
    let a=text(&q["action"]);
    let x=text(&q["value"]);
    if v["occupied"]==true{return Err(INVALID_STATE)}
    if a=="stash"&&v["dirty"]==true{
        if v["protected"]==true{return Err((StatusCode::FORBIDDEN,"보호 파일이 있는 작업 폴더에서는 전체 임시 보관을 지원하지 않습니다."))}
        git(d,&["stash","push","-u","-m",&format!("Hub t:{}",text(&q["ownerTerm"]))])?;
        if !git(d,&["status","--porcelain","-z"])?.is_empty(){
            return Err((StatusCode::CONFLICT,"임시 보관 후 변경 파일이 남았습니다. 보관 목록과 파일을 확인하세요."))
        }
        return Ok(())
    }
    if v["dirty"]==true{return Err(INVALID_STATE)}
    if a=="apply"&&rows(v,"saves").iter().any(|r|r["id"]==x){
        git(d,&["stash","apply",x])?;
        return Ok(())
    }
    if x.is_empty()||x.len()>240||x=="HEAD"||x.starts_with('-')||x.chars().any(char::is_control){return Err(INVALID)}
    let other=v["branch"]!=x&&rows(v,"local").iter().any(|n|n==x);
    match a{
        "create"=>{
            git(d,&["check-ref-format",&format!("refs/heads/{x}")]).map_err(|_|INVALID)?;
            git(d,&["switch","-c",x])?;
        },
        "track"=>{
            let name=if rows(v,"tracking").iter().any(|b|b==x){x.into()}else{format!("origin/{x}")};
            if !rows(v,"tracking").iter().any(|b|b==&name){return Err(INVALID)}
            git(d,&["switch","--track","--",&name])?;
        },
        "switch" if other=>{git(d,&["switch","--no-guess","--",x])?;},
        "merge" if other&&v["branch"]!=""=>{
            git(d,&["merge","--ff-only","--no-autostash",&format!("refs/heads/{x}")])?;
        },
        "pruneTask" if rows(v,"merged").iter().any(|b|b["id"]==x&&b["tip"]==q["tip"])=>{
            git(d,&["branch","-d","--",x])?;
        },
        _=>return Err(INVALID)
    }
    Ok(())
}
