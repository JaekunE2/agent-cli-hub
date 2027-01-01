use super::*;
use std::path::{Path,PathBuf};
pub(in crate::projects) fn key(full:&Path)->String{
    let clean=full.to_string_lossy().replace('\\',"/");
    icu_normalizer::ComposingNormalizerBorrowed::new_nfc()
        .normalize(&format!("{}/",clean.trim_end_matches('/'))).to_lowercase()
}
pub(super) fn folder(p:&V,t:&V)->Option<PathBuf>{
    let version=rows(&p["versions"]).iter().find(|r|r["number"]==t["version"]);
    let cwd=if let Some(v)=version.filter(|v|!text(&v["snapshotId"]).is_empty()){text(&v["workspace"])}
        else if !text(&t["worktreePath"]).is_empty(){text(&t["worktreePath"])}else{text(&p["cwd"])};
    crate::library::files::absolute(cwd).ok()
}
pub(super) fn near(a:&str,b:&str)->bool{a.starts_with(b)||b.starts_with(a)}
pub(in crate::projects) fn check(data:&V,p:&V,t:&V,terms:&[V])->std::result::Result<(),Reply>{
    if cycle::uncertain(t,&data["links"][text(&p["id"])]){
        return Err(conflict("이 카드의 하위 대화 실행 상태를 먼저 확인하세요."))
    }
    if rows(&t["writePaths"]).is_empty(){return Ok(())}
    let cwd=folder(p,t).ok_or_else(||deny(INVALID))?;
    let targets=rows(&t["writePaths"]).iter().map(|v|key(&cwd.join(text(v)))).collect::<Vec<_>>();
    let matches=|f:&Path|{let f=key(f);targets.iter().any(|v|near(v,&f))};
    for proj in rows(&data["projects"]){
        for task in rows(&proj["tasks"]){
            if proj["id"]==p["id"]&&task["id"]==t["id"]||rows(&task["writePaths"]).is_empty()||
                !task["nativeLaunch"].is_object()&&!matches!(text(&task["stage"]),"doing"|"review"|"merge"){continue}
            let Some(dir)=folder(proj,task)else{continue};
            if rows(&task["writePaths"]).iter().any(|v|matches(&dir.join(text(v)))){
                return Err(conflict("같은 작업 폴더에서 다른 카드가 수정하거나 검토 중인 경로입니다."))
            }
        }
    }
    let normal=terms.iter().filter(|v|v["exited"].is_null()&&v["projectTask"].is_null()&&
        v["remoteRun"].is_null()&&v["restoring"]!=true&&matches(Path::new(text(&v["cwd"]))));
    let mut rules=None;
    for term in normal{
        if rules.is_none(){rules=crate::history::policy::read()}
        let changed=crate::history::extras::edits::recent(term,rules.as_ref().ok_or_else(||deny(IO))?);
        if changed.iter().any(|name|matches(&Path::new(text(&term["cwd"])).join(name))){
            return Err(conflict("일반 세션에서 최근 변경한 경로입니다. 편집 중인 파일을 확인하세요."))
        }
    }
    Ok(())
}
