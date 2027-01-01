use super::*;

pub(super) fn protect_data(root:&Path)->Result<(),&'static str>{
    let tracked=git_run(root,&["ls-files","--cached","--others","--exclude-standard","-z"])
        .map_err(|_|CHANGED)?;
    if tracked.split('\0').any(protected) {
        return Err("설정이나 세션 파일이 Git에 포함되어 있습니다. 사용자 데이터를 제외한 뒤 다시 시도하세요.")
    }
    Ok(())
}

pub(super) fn snapshot(root:&Path, before:&str)->Result<V,&'static str>{
    protect_data(root)?;
    let tree=crate::projects::details::verification::working_tree(root.to_str().ok_or(CHANGED)?)
        .ok_or("수정 파일을 안전하게 확인할 수 없습니다. 직접 보관한 뒤 다시 시도하세요.")?;
    if tree["head"]!=before || !tree["fingerprint"].is_string() {return Err(CHANGED)}
    Ok(tree["fingerprint"].clone())
}

// Only an exact match can acknowledge a stop before stash or after stash apply.
pub(in super::super) fn unchanged(root:&Path,plan:&V)->bool{
    plan["beforeTree"].is_string() && snapshot(root,text(&plan["commit"])).as_ref()==Ok(&plan["beforeTree"])
}

pub(super) fn find(root:&Path,plan:&V)->Result<String,&'static str>{
    const MISSING:&str="업데이트 보관본을 하나로 특정할 수 없습니다. Git stash 목록을 확인하세요.";
    let old=text(&plan["commit"]);
    let marker=text(&plan["stashMarker"]);
    if !marker.starts_with("hub-update-") || !oid(old){return Err(CHANGED)}
    let list=git_run(root,&["stash","list","--format=%H%x00%s"]).map_err(|_|MISSING)?;
    let suffix=format!(": {marker}");
    let mut found=None;
    for line in list.lines(){
        let Some((id,subject))=line.split_once('\0') else {continue};
        if oid(id) && subject.ends_with(&suffix) &&
            git_trimmed(root,&["rev-parse","--verify",&format!("{id}^1")])==old {
            if found.is_some(){return Err(MISSING)}
            found=Some(id.to_owned());
        }
    }
    found.ok_or(MISSING)
}
