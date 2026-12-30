use super::*;
fn supported(file:&Path)->bool{
    let ext=file.extension().and_then(|x|x.to_str()).unwrap_or("").to_ascii_lowercase();
    matches!(ext.as_str(),"js"|"jsx"|"ts"|"tsx"|"cjs"|"mjs"|"cts"|"mts"|"c"|"h"|"cpp"|"hpp"|"cxx"|"hxx"|
        "css"|"html"|"htm"|"java"|"cs"|"rs"|"go"|"py"|"rb"|"md"|"txt"|"json"|"yaml"|"yml"|"toml"|"sql"|"ps1"|"sh")
}
pub(crate) fn capture(dir:&str,at:u64){
    let Ok(mut r)=path::root(&json!({"cwd":dir}),false,&[])else{return};
    if !path::safe_root(&r.dir)||!snapshot_path(&r.dir){return}
    r.remote=true;
    let mut dirs=vec![r.dir.clone()];
    let mut left=16*MIB;
    let mut count=0;
    while let Some(folder)=dirs.pop(){
        if !files::directory(&folder).unwrap_or(false)||folder.join(".git").symlink_metadata().is_ok(){continue}
        let Ok(items)=fs::read_dir(&folder)else{continue};
        for entry in items.flatten(){
            count+=1;
            if count>1500||left==0{return}
            let name=entry.file_name();
            let Some(name)=name.to_str()else{continue};
            if name.starts_with('.')||!r.allowed(name){continue}
            let p=entry.path();
            let Some(m)=plain(&p)else{continue};
            if m.is_dir(){
                if snapshot_path(&p){dirs.push(p)}
                continue
            }
            if !m.is_file()||!supported(&p)||m.len()>left.min(256*1024)as u64||read::mtime(&m)>at{continue}
            let Some(rel)=p.strip_prefix(&r.dir).ok().and_then(Path::to_str)else{continue};
            let Ok(f)=r.file(rel)else{continue};
            let Ok(_lock)=dispatch::WRITE.try_lock()else{continue};
            let Ok(Some(bytes))=files::read(&f.full,left.min(256*1024))else{continue};
            left-=bytes.len();
            if bytes.contains(&0)||std::str::from_utf8(&bytes).is_err(){continue}
            if plain(&p).is_some_and(|now|now.len()==m.len()&&now.modified().ok()==m.modified().ok()){
                let _=history::backup(&r,&f,&bytes);
            }
        }
    }
}
