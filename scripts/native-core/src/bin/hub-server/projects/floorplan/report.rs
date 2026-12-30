use super::*;
pub(super) fn save(t:&scope::Target,b:&V,token:&str)->Check<V>{
    let value=s(&b["content"]).trim();
    if value.is_empty()||value.len()>900*1024||value.contains('\0')||!token.is_empty()&&value.contains(token){
        return Err(invalid())
    }
    let name=s(&b["filename"]);
    let name=if name.is_empty(){"FLOORPLAN.md"}else{name};
    let stem=name.strip_suffix(".md").or_else(||name.strip_suffix(".MD")).unwrap_or(name);
    if stem.is_empty()||stem.len()>128||stem.starts_with('.')||stem.ends_with('.')||!stem.chars().all(|c|c.is_alphanumeric()||
        matches!(c,'-'|'_'|'.'))||!crate::git_review::code_allowed(stem){return Err(invalid())}
    let raw=clean(value,token)+"\n";
    for i in 1..=100{
        let file=if i==1{format!("{stem}.md")}else{format!("{stem}-{i}.md")};
        if !crate::projects::refs::valid_filename(&file){return Err(invalid())}
        let path=t.dir.join(&file);
        if path.try_exists().map_err(|_|failed())?{continue}
        files::create(&path,raw.as_bytes()).map_err(|_|failed())?;
        return Ok(json!({"ok":true,"path":path,"fileName":file}))
    }
    Err(error(StatusCode::CONFLICT,"같은 이름의 보고서가 많습니다. 다른 파일 이름을 선택하세요."))
}
