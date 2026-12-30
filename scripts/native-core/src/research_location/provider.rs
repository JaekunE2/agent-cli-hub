use super::*;
pub(crate) fn discover(root:&Path,mut record:impl FnMut(&str,&V,&Path)){
    if !plain(root,true){return}
    let Ok(entries)=fs::read_dir(root)else{return};
    let mut dirs:Vec<_>=entries.flatten().map(|e|e.path()).collect();
    dirs.sort();
    for dir in dirs.into_iter().filter(|d|plain(d,true)){
        let Some(m)=json(&dir.join("plugin.json")).filter(V::is_object)else{continue};
        let id=match &m["id"]{
            V::Null=>None,V::String(s)=>Some(s.as_str()),_=>continue
        }.filter(|s|!s.is_empty()).unwrap_or_else(||dir.file_name().and_then(|s|s.to_str()).unwrap_or(""));
        if id.len()<=48&&id.starts_with(|c:char|c.is_ascii_alphanumeric())&&
            id.bytes().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||matches!(c,b'_'|b'-')){
            record(id,&m,&dir);
        }
    }
}
pub(super) fn find(hub:&Path)->Option<PathBuf>{
    let mut all=Vec::<(String,PathBuf,V)>::new();
    for root in ["plugins","local/plugins"]{
        if root.contains('/')&&!plain(&hub.join("local"),true){continue}
        super::discover(&hub.join(root),|id,m,dir|{
            let old=all.iter().position(|row|row.0==id);
            let item=(id.to_owned(),dir.to_owned(),m.clone());
            if let Some(i)=old{all[i]=item}else{all.push(item)}
        });
    }
    let pattern=regex::Regex::new(r"\$\{([A-Z][A-Z0-9_]*)\}").ok()?;
    for (_,dir,m) in all{
        let Some(raw)=m["provides"]["researchHarness"].as_str().filter(|s|s.len()<=2048)else{continue};
        if let Some(api)=m.get("apiVersion"){
            if api!=1&&api!="1"{continue}
            if let Some(range)=m["requires"]["ccd"].as_str(){
                if !versions::satisfies(include_str!("../../../../VERSION").trim(),range){continue}
            }
        }
        let settings=json(&dir.join("settings.json")).unwrap_or_default();
        let mut value=String::new();
        let mut tail=0;
        for c in pattern.captures_iter(raw){
            let token=c.get(0)?;
            value.push_str(&raw[tail..token.start()]);
            value.push_str(settings[&c[1]].as_str().unwrap_or(""));
            if value.len()>4096{break}
            tail=token.end();
        }
        if value.len()>4096{continue}
        value.push_str(&raw[tail..]);
        if value.trim().is_empty(){continue}
        let Some(path)=join(&dir,Path::new(value.trim()))else{continue};
        if path.ancestors().all(|p|plain(p,true))&&(plain(&path.join("config.json"),false)||
            plain(&path.join("lib"),true)&&plain(&path.join("lib/project.js"),false)){return Some(path)}
    }
    None
}
