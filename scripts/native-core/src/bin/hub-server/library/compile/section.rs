use super::*;
pub(super) fn allowed(id:&str)->bool{
    static RE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||regex::Regex::new(
        r#"^(concepts|entities|comparisons)/[^\\/:*?"<>|#\[\]^\x00-\x1f]{1,100}\.md$"#).unwrap());
    RE.is_match(id)
}
fn mark(raw:&Value,old:&str,s:&str)->Result<String,String>{
    static RE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||regex::Regex::new(
        r"(?m)^<!-- wiki-source:([a-f0-9]{64}):([a-f0-9]{64}) -->$").unwrap());
    let mut versions=serde_json::Map::new();
    for m in RE.captures_iter(old){versions.insert(m[1].into(),json!(&m[2]));}
    versions.insert(digest(text(&raw["id"]).as_bytes()),raw["sourceHash"].clone());
    let mut tags=String::new();
    for (key,v) in versions{tags+=&format!("<!-- wiki-source:{key}:{} -->\n",text(&v));}
    if s.matches(END).count()!=1{return Err(INVALID.into())}
    Ok(RE.replace_all(s,"").replace(END,&(tags+END)))
}
pub(super) fn prepare(c:&Config,scan:&scan::Scan,b:&Value,raw:&Value,token:&str)->Result<Change,String>{
    let prior=scan.pages.iter().find(|p|p["id"]==b["id"]);
    let id=if let Some(p)=prior{
        if !p["revision"].is_string()||p["revision"]!=b["revision"]{return Err(REFRESH.into())}
        text(&p["id"]).to_owned()
    }else{
        if !b["id"].is_null()||!b["revision"].is_null()||scan.skipped!=0{return Err(REFRESH.into())}
        save::new_id(b,token)?
    };
    if !allowed(&id){return Err(INVALID.into())}
    let file=c.root.join(&id);
    files::ensure(file.parent().ok_or(BAD)?)?;
    let old=files::read(&file,65536)?;
    if old.as_ref().map(|v|digest(v))!=prior.map(|p|text(&p["revision"]).to_string()){return Err(REFRESH.into())}
    let body=mark(raw,prior.map_or("",|p|text(&p["text"])),text(&b["text"]))?;
    if body.len()>65536||body.contains('\0')||clean(&body,token)!=body{return Err(INVALID.into())}
    Ok(Change{id,body,old})
}
