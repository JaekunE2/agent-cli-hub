use super::*;
mod folders;
fn valid(n:&str)->bool{
    (1..=100).contains(&n.chars().count()) && !n.starts_with('.') &&
        n.chars().all(|c|c.is_alphanumeric()||"_.-".contains(c))
}
fn hidden(root:&Path,agent:&str)->Result<HashSet<String>,Fail>{
    let data=File::open(root.join("manifest.json"))?.read()?.unwrap_or_default();
    let mut out=HashSet::new();
    for row in data["removedSkills"].as_array().into_iter().flatten().filter_map(V::as_str){
        out.insert(row.to_lowercase());
    }
    for (name,cfg) in data["skills"].as_object().into_iter().flatten(){
        if cfg["enabled"]==false || cfg["targets"].as_array().is_some_and(|v|!v.iter().any(|t|t==agent)){
            out.insert(name.to_lowercase());
        }
    }
    Ok(out)
}
pub(super) fn run(agent:&str,cwd:Option<&Path>)->Result<Vec<V>,Fail>{
    let root=vault()?;
    let excluded=hidden(&root,agent)?;
    let mut found=BTreeMap::new();
    for (path,commands) in folders::list(agent,cwd)?{
        if !files::directory(&path).unwrap_or(false){continue}
        let Ok(items)=std::fs::read_dir(path)else{continue};
        for entry in items.flatten().take(1000) {
            let Ok(raw)=entry.file_name().into_string() else{continue};
            let (file,base)=if commands{
                if !raw.to_lowercase().ends_with(".md"){continue}
                (entry.path(),&raw[..raw.len()-3])
            }else{
                if !valid(&raw)||excluded.contains(&raw.to_lowercase()){continue}
                let path=entry.path();
                let linked=root.join("skills").join(&raw);
                let p=if files::directory(&path).unwrap_or(false){path}
                    else if folders::linked(&path,&linked){linked}else{continue};
                (p.join("SKILL.md"),raw.as_str())
            };
            let Some(meta)=frontmatter::info(&file) else{continue};
            let name=if agent=="claude" || meta.name.is_empty(){base}else{&meta.name};
            if meta.hidden || !valid(name) || !commands && excluded.contains(&name.to_lowercase()){continue}
            let prefix=if agent=="codex"{"$"}else{"/"};
            let cmd=format!("{prefix}{name}");
            found.entry(cmd.to_lowercase()).or_insert_with(||json!({"command":cmd,
                "description":crate::redaction::clean(&meta.description,""),"takesArgs":true}));
        }
    }
    Ok(found.into_values().collect())
}
