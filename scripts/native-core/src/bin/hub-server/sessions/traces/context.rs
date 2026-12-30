use super::*;
use crate::library::files::{directory,absolute};
use std::path::Path;

const NAMES:[&str;7]=["AGENTS.md","CLAUDE.md",".claude/CLAUDE.md","GEMINI.md",".gemini/GEMINI.md","MEMORY.md",".cursorrules"];
pub(super) fn instructions(cwd:&str,remote:bool)->Vec<V>{
    let mut rows=vec![];
    let mut seen=HashSet::new();
    let mut add=|root:&Path,name:&str,scope:&str|{
        let path=root.join(name);
        if !seen.insert(path.clone()){return}
        if name.contains('/')&&!path.parent().is_some_and(|p|crate::settings::check(p,true).unwrap_or(false)){return}
        let Some(m)=files::plain(&path).filter(|m|m.is_file())else{return};
        let at=m.modified().ok().and_then(|t|t.duration_since(std::time::UNIX_EPOCH).ok()).map(|v|v.as_millis());
        if remote{rows.push(json!({"path":format!("지침 {}",rows.len()+1),"scope":scope,"size":m.len()}))}
        else{rows.push(json!({"scope":scope,"name":path.file_name().and_then(|v|v.to_str()),
            "path":path,"size":m.len(),"mtime":at}))}
    };
    if let Some(root)=absolute(cwd).ok().filter(|p|directory(p).unwrap_or(false)){
        for (i,dir) in root.ancestors().take(3).enumerate(){
            for name in NAMES{add(dir,name,if i==0{"workspace"}else{"parent"})}
            if dir.join(".git").symlink_metadata().is_ok(){break}
        }
    }
    if let Some(home)=std::env::var("USERPROFILE").or_else(|_|std::env::var("HOME")).ok()
        .and_then(|s|absolute(&s).ok()).filter(|p|directory(p).unwrap_or(false)){
        add(&home,".claude/CLAUDE.md","global");
        add(&home,".codex/AGENTS.md","global");
    }
    rows
}
