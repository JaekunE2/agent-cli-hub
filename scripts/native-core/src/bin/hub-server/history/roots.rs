use super::*;
pub fn discover()->Vec<Source>{
    let mut out=vec![];
    super::super::gemini::discover(&mut out);
    let Some(home)=env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).map(PathBuf::from)
        .filter(|p|p.is_absolute())else{return out};
    let codex=env::var_os("CODEX_HOME").map(PathBuf::from).unwrap_or_else(||home.join(".codex"));
    for (root,name,agent,depth) in [(&codex,"sessions","codex",3),(&codex,"archived_sessions","codex",3),(&home.join(".claude"),"projects","claude",1)]{
        if root.is_absolute()&&plain(root).is_some_and(|m|m.is_dir()){
            walk(root,&root.join(name),agent,depth,&mut out)
        }
    }
    let root=home.join(".gemini");
    if plain(&root).is_some_and(|m|m.is_dir()){
        for name in ["antigravity","antigravity-cli","antigravity-ide"]{
            let brain=root.join(name).join("brain");
            if !plain(&root.join(name)).is_some_and(|m|m.is_dir())||!plain(&brain).is_some_and(|m|m.is_dir()){continue}
            let Ok(entries)=fs::read_dir(&brain)else{continue};
            for e in entries.flatten(){
                let id=e.file_name();
                let Some(id)=id.to_str().filter(|s|valid(s))else{continue};
                let log=e.path().join(".system_generated/logs");
                if !log.ancestors().take(3).all(|p|plain(p).is_some_and(|m|m.is_dir())){continue}
                for file in ["transcript_full.jsonl","transcript.jsonl"]{
                    add(&root,&log.join(file),id,"agy",&mut out)
                }
            }
        }
    }
    out.sort_by_key(|s|std::cmp::Reverse(s.mtime));
    let mut seen=std::collections::HashSet::new();
    out.retain(|s|seen.insert(s.id.clone()));
    out
}
