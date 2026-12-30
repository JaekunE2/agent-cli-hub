use super::*;
use transaction::{Change,File};
const LIMIT:usize=256*1024;
fn valid(s:&str)->bool{
    let reserved=matches!(s,"aux"|"nul"|"con"|"prn")||
        s.strip_prefix("com").or_else(||s.strip_prefix("lpt"))
            .is_some_and(|n|n.len()==1&&n.as_bytes()[0].is_ascii_digit());
    !reserved&&(2..=49).contains(&s.len())&&!s.starts_with('-')&&s.bytes()
        .all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||c==b'-')
}
pub(super) fn export(root:&Path)->Result<V>{
    let dir=root.join("skills");
    let mut items=vec![];
    if files::directory(&dir).map_err(|_|IO)?{
        let mut total=0;
        for entry in std::fs::read_dir(dir).map_err(|_|IO)?{
            let item=entry.map_err(|_|IO)?;
            let Ok(slug)=item.file_name().into_string()else{continue};
            if !valid(&slug)||!item.file_type().map_err(|_|IO)?.is_dir(){continue}
            if !files::directory(&item.path()).map_err(|_|IO)?{continue}
            let path=item.path().join("SKILL.md");
            let Some(raw)=files::read(&path,LIMIT).map_err(|_|IO)?else{continue};
            total+=raw.len();
            if total>MAX{return Err(LARGE)}
            if items.len()>=50{return Err((Code::BAD_REQUEST,"플레이북은 최대 50개까지 지원합니다."))}
            items.push(json!({"slug":slug,"content":std::str::from_utf8(&raw).map_err(|_|IO)?}))
        }
    }
    items.sort_by(|a,b|text(&a["slug"]).cmp(text(&b["slug"])));
    Ok(V::Array(items))
}
pub(super) fn import(root:&Path,items:&[V],changes:&mut Vec<Change>)->Result<()>{
    let mut ids=std::collections::HashSet::new();
    if items.len()>50{return Err(INVALID)}
    for item in items{
        let slug=text(&item["slug"]);
        let content=item["content"].as_str().ok_or(INVALID)?;
        if !valid(slug)||!ids.insert(slug)||content.len()>LIMIT||content.contains('\0'){return Err(INVALID)}
        let path=root.join("skills").join(slug).join("SKILL.md");
        File::open(path)?.stage(changes,content.as_bytes().to_vec())?;
    }
    Ok(())
}
