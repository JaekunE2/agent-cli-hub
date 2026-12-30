use super::*;
mod edits;
mod impact;
mod summary;
mod regression;

pub(super) fn read(op:&str,s:&scope::Scope,q:&V,terms:&[V])->Result<V>{
    let dir=directory(&s.cwd)?;
    if op=="git-summary"{
        if s.remote{return Err(DENIED)}
        return summary::read(&dir,q["diff"]=="1")
    }
    let context=q["context"]=="1";
    let live=|t:&V|target::eligible(t)&&t["restoring"]!=true&&t["hibernation"]!=true;
    if (context||op=="impact")&&!terms.iter().any(|t|live(t)&&same(Path::new(text(&t["cwd"])),Path::new(&dir))){
        return Err(DENIED)
    }
    let cwd=Path::new(&dir);
    let root=boundary(cwd);
    if op=="impact"{
        if s.remote{return Err(DENIED)}
        let Some(path)=root else{return Ok(json!({"ok":true,"git":false}))};
        return impact::read(path.to_str().ok_or(INVALID)?,text(&q["file"]))
    }
    let top=root.unwrap_or(cwd);
    let agents=terms.iter().filter(|t|{
        if !live(t){return false}
        let p=Path::new(text(&t["cwd"]));
        same(p,cwd)||p.ancestors().any(|x|same(x,top))&&boundary(p).is_some_and(|v|same(v,top))
    }).collect::<Vec<_>>();
    if !context&&agents.len()<2{return Ok(json!({"ok":true,"overlaps":[]}))}
    let mut info=edits::view(&agents,top,context,s.remote)?;
    info["root"]=json!(s.label(top.to_str().ok_or(INVALID)?));
    info["git"]=json!(root.is_some());
    Ok(info)
}
fn boundary(p:&Path)->Option<&Path>{
    p.ancestors().find(|a|a.join(".git").exists())
}
pub(super) fn same(a:&Path,b:&Path)->bool{
    a==b||cfg!(windows)&&a.as_os_str().eq_ignore_ascii_case(b.as_os_str())
}
