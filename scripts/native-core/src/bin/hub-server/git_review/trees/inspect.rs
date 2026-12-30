use super::*;
pub(super) fn status(r:&mut V,d:&str,base:&str){
    let dir=text(&r["path"]);
    let p=Path::new(dir);
    let current=session::same(p,Path::new(d));
    let exists=files::directory(p).unwrap_or(false);
    let mut reasons=vec![];
    let mut unknown=!exists||r["bare"]==true||r["prunable"]==true;
    if current{reasons.push("현재 Git 작업 폴더".to_owned())}
    if r["hasActiveTerm"]==true{reasons.push("실행 중인 터미널".into())}
    if r["locked"]==true{reasons.push("잠김".into())}
    if r["inProjects"]==true{reasons.push("프로젝트 참조 중".into())}
    if !unknown&&!current&&r["locked"]!=true&&r["hasActiveTerm"]!=true{
        let head=text(&r["head"]);
        let ahead=if oid(head)&&oid(base){git(d,&["rev-list","--count",&format!("{base}..{head}")]).ok().and_then(|s|s.trim().parse::<u64>().ok())}else{None};
        let state=git(dir,&["status","--porcelain=v1","--no-renames","-z","--untracked-files=normal","--ignored=matching","--ignore-submodules=none"]);
        if let (Some(n),Ok(raw))=(ahead,state){
            if raw.split_terminator('\0').any(|s|s.starts_with("!! ")){reasons.push("Git 무시 파일 포함".into())}
            let dirty=raw.split_terminator('\0').filter(|s|!s.starts_with("!! ")).count();
            if n>0{reasons.push(format!("미병합 커밋 {n}개"))}
            if dirty>0{reasons.push(format!("미커밋 {dirty}건"))}
            r["dirtyCount"]=json!(dirty);r["aheadCount"]=json!(n);
        }else{unknown=true}
    }
    if unknown{reasons.push("폴더 상태 확인 불가".into())}
    r["exists"]=json!(exists);
    r["unknown"]=json!(unknown);
    r["safety"]=json!(if reasons.is_empty(){"safe"}else if r["inProjects"]==true&&reasons.len()==1{"referenced"}else{"protected"});
    if reasons.is_empty(){reasons.push("병합 완료 · 깨끗함".into())}
    r["reasons"]=json!(reasons);
}
