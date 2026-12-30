use super::*;

pub fn config(h:&Path)->io::Result<V>{
    let mut cfg=object(&h.join("config.json"))?;
    let root=env::var_os("RH_PROJECTS_ROOT").filter(|p|!p.is_empty()).map(PathBuf::from)
        .unwrap_or_else(||PathBuf::from(cfg["projects_root"].as_str().filter(|s|!s.is_empty()).unwrap_or("../research")));
    cfg["projects_root"]=json!(std::path::absolute(h.join(root))?);
    Ok(cfg)
}
pub fn list(cfg:&V)->io::Result<Vec<V>>{
    let root=Path::new(val(&cfg["projects_root"]));
    let mut projects=vec![];
    if !root.try_exists()?{return Ok(projects)}
    for entry in fs::read_dir(root)?{
        let entry=entry?;
        if !entry.file_type()?.is_dir()||entry.file_name().to_string_lossy().starts_with(".research-"){continue}
        let dir=entry.path();
        let r=dir.join("research");
        if !r.symlink_metadata().is_ok_and(|m|m.is_dir()){continue}
        let file=r.join("state.json");
        if !file.symlink_metadata().is_ok_and(|m|m.is_file()){continue}
        if let Ok(state)=object(&file){projects.push(json!({"dir":dir,"state":state}))}
    }
    projects.sort_by(|a,b|val(&a["dir"]).cmp(val(&b["dir"])));
    Ok(projects)
}
pub fn slug(name:&str)->String{
    let mut s=String::new();
    let mut dash=false;
    for ch in name.to_lowercase().chars(){
        if ch.is_alphanumeric(){
            if dash&&!s.is_empty(){s.push('-')}
            s.push(ch);
            dash=false;
        }else{dash=true}
    }
    if s.is_empty(){format!("project-{}",Utc::now().timestamp_millis())}else{
        let mut len=0;
        s.chars().take_while(|ch|{len+=ch.len_utf16();len<=48}).collect()
    }
}
