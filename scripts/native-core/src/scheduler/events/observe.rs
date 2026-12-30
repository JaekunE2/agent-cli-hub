use super::*;
pub fn parents(b:&V)->Result<Vec<V>>{
    let t=&b["trigger"];
    if b["parent"]!=true{return Err("선행 스케줄을 확인하세요.")}
    Ok(rows(&b["runs"]).iter().rev().filter(|r|
        r["scheduleId"]==t["target"]&&r["status"]==t["event"]&&!yes(&r["retryOf"])&&
        !matches!(text(&r["reason"]),"TIMEOUT"|"CANCELLED"|"APP_INTERRUPTED"|"WORKER_UNCERTAIN"|"VERIFICATION_UNCONFIRMED")
    ).map(|r|r["id"].clone()).collect())
}
pub fn files(dir:String)->Result<Vec<String>>{
    let err="Cannot inspect schedule directory";
    let mut names=vec![];
    for entry in std::fs::read_dir(dir).map_err(|_|err)?{
        let entry=entry.map_err(|_|err)?;
        if !entry.file_type().map_err(|_|err)?.is_file(){continue}
        let name=entry.file_name().into_string().map_err(|_|err)?;
        if name.starts_with('.')||matches!(name.rsplit_once('.').map(|(_,e)|e.to_ascii_lowercase()).as_deref(),
            Some("tmp"|"part"|"crdownload")){continue}
        names.push(name);
        if names.len()>10000{return Err("폴더의 파일 수가 1만 개를 초과했습니다.")}
    }
    names.sort_by(|a,b|a.encode_utf16().cmp(b.encode_utf16()));
    Ok(names)
}
