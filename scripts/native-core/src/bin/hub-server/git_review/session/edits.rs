use super::*;
use std::collections::{BTreeMap,BTreeSet};
fn relative(top:&Path,dir:&str,name:&str,remote:bool)->Option<String>{
    let p=Path::new(dir).join(name);
    let p=files::absolute(p.to_str()?).ok()?;
    let parent=p.parent()?;
    let start=parent.ancestors().find(|a|same(a,top))?;
    let rel=p.strip_prefix(start).ok()?.to_str()?.replace('\\',"/");
    if !valid_file(&rel)||remote&&!stats::allowed(&rel)||!files::directory(parent).ok()?{return None}
    if !crate::history::files::plain(&p)?.is_file(){return None}
    if boundary(parent).is_some_and(|root|!same(root,top)){return None}
    Some(rel)
}
pub(super) fn view(agents:&[&V],top:&Path,context:bool,remote:bool)->Result<V>{
    let policy=crate::history::policy::read().ok_or(FAILED)?;
    let mut sessions=Vec::new();
    let mut seen=BTreeSet::new();
    let mut writers=BTreeMap::<String,(String,Vec<String>)>::new();
    for t in agents{
        let sid=text(&t["sessionId"]);
        if policy.hidden.contains(sid)||!sid.is_empty()&&!seen.insert(sid){continue}
        let agent=text(&t["agent"]);
        let agent=if matches!(agent,"codex"|"claude"|"agy"|"cursor"|"gemini"){agent}else{"CLI"};
        let label=format!("{agent} t:{}",text(&t["id"]));
        let mut files=BTreeSet::new();
        for name in crate::history::extras::edits::recent(t,&policy).iter().take(128){
            let Some(path)=relative(top,text(&t["cwd"]),name,remote)else{continue};
            if !files.insert(path.clone()){continue}
            let k=if cfg!(windows){path.to_lowercase()}else{path.clone()};
            let (_,names)=writers.entry(k).or_insert((path,vec![]));
            if !names.contains(&label){names.push(label.clone())}
        }
        if context{sessions.push(json!({"id":t["id"],"label":label,"files":files}))}
    }
    let overlaps=writers.into_values().filter(|(_,a)|a.len()>1)
        .map(|(path,a)|json!({"path":path,"agents":a})).collect::<Vec<_>>();
    Ok(json!({"ok":true,"sessions":sessions,"overlaps":overlaps}))
}
