use super::*;
use crate::code::review::Candidate;

pub(super) struct Plan{
    pub changes:Vec<(Candidate,Option<String>)>,
    pub titles:Vec<String>,
}
pub(super) fn prepare(doc:&V,token:&str,name:&str,args:V)->Result<Plan>{
    let cwd=text(&doc["cwd"]);
    if !matches!(text(&args["cwd"]),""|".")&&text(&args["cwd"])!=cwd{return Err(UNSAFE)}
    let sections=if name=="apply_patch"{patch::split(text(&args["patch"])).ok_or(UNSAFE)?}else{vec![args]};
    let mut out=Plan{changes:Vec::new(),titles:Vec::new()};
    let mut paths=Vec::<String>::new();
    let count=sections.len();
    let mut budget=4*1024*1024usize;
    for args in sections{
        let path=if name=="apply_patch"{patch::path(text(&args["patch"])).ok_or(UNSAFE)?}else{text(&args["path"])};
        let (_,rel)=workspace::path::resolve(&[cwd.to_owned()],path).map_err(|_|UNSAFE)?;
        let key=format!("{}/",rel.to_lowercase());
        if paths.iter().any(|p|p.starts_with(&key)||key.starts_with(p)){return Err(UNSAFE)}
        paths.push(key);
        let file=crate::code::review::open(cwd,&rel).ok_or(UNSAFE)?;
        budget=budget.checked_sub(file.source().len()).ok_or(UNSAFE)?;
        let next=preview::build(name,&args,path,file.source(),file.kind()).ok_or(UNSAFE)?;
        let mut title=preview::title(token,cwd,&rel,file.source(),next.as_deref(),file.kind()).ok_or(UNSAFE)?;
        if count>1{
            title=format!("{} / {count} · 모든 파일 승인 후 적용합니다.\n{title}",paths.len());
        }
        out.titles.push(title);
        out.changes.push((file,next));
    }
    Ok(out)
}
