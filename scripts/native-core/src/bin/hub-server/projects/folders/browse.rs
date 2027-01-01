use super::*;

fn markers(dir:&Path,full:bool)->Vec<&'static str>{
    let mut out=vec![];
    for (label,names) in [("Git",".git"),("Node.js","package.json"),("Python","pyproject.toml requirements.txt setup.py"),
        ("Rust","Cargo.toml"),("Go","go.mod"),("Java","pom.xml build.gradle build.gradle.kts"),
        ("Docker","Dockerfile docker-compose.yml"),("README","README.md README.ko.md")]{
        if !full&&label=="Rust"{break}
        if names.split_whitespace().any(|name|dir.join(name).symlink_metadata().is_ok()){out.push(label)}
    }
    out
}

pub(super) fn list(raw:&str)->Result<V>{
    let base=workspace()?;
    let internal=base.join("projects");
    let workspace=base.parent().unwrap_or(&base);
    let target=if raw.trim().is_empty(){workspace.to_owned()}else{path(raw)?};
    let exists=files::directory(&target).map_err(|_|INVALID)?;
    let dir=if exists{target.as_path()}else{target.parent().ok_or(INVALID)?};
    // A first project can be inspected before saving creates the internal projects folder.
    let dir=if dir==internal&&files::directory(dir)==Ok(false){base.as_path()}else{dir};
    if files::directory(dir)!=Ok(true){return Err(INVALID)}
    let mut names=vec![];
    let mut dirs=vec![];
    let mut count=0;
    for entry in std::fs::read_dir(dir).map_err(|_|INVALID)?.flatten(){
        let Ok(name)=entry.file_name().into_string() else{continue};
        if name.starts_with('.')||!crate::git_review::code_allowed(&name)||
            matches!(name.to_ascii_lowercase().as_str(),"$recycle.bin"|"system volume information"|"node_modules"|"__pycache__"){continue}
        let Ok(kind)=entry.file_type() else{continue};
        if kind.is_dir(){
            if dirs.len()<150&&matches!(crate::settings::check(&entry.path(),true),Ok(true)){
                let path=entry.path();
                dirs.push(json!({"markers":markers(&path,false),"name":name,"path":path}));
            }
        }else if kind.is_file(){
            if names.len()<40{names.push(name)}
        }else{continue}
        count+=1;
    }
    dirs.sort_by_key(|d|std::cmp::Reverse(d["markers"].as_array().map_or(0,Vec::len)));
    let info=json!({"exists":true,"fileCount":count,"isExistingProject":count>0,"markers":markers(dir,true)});
    let mut requested=if exists{info.clone()}else{
        json!({"exists":false,"fileCount":0,"isExistingProject":false,"markers":[]})
    };
    requested["isInternal"]=target.starts_with(&internal).into();
    Ok(json!({"current":dir,"parent":dir.parent(),"drives":quick::drives(),"dirs":dirs,"files":names,
        "quick":quick::shortcuts(workspace,&internal),"info":info,"targetInfo":requested,
        "host":std::env::var("COMPUTERNAME").unwrap_or_default()}))
}
