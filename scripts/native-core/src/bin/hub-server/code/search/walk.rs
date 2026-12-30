use super::*;
pub(super) fn visit(r:&Root,contents:bool,mut found:impl FnMut(File,&fs::Metadata)->bool)->bool{
    let mut seen=0;
    let mut bytes=0;
    let mut count=0;
    if contents{
        if let Some(list)=crate::git_review::searchable(&r.dir){
            let mut unique=std::collections::HashSet::new();
            for rel in list.split_terminator('\0'){
                seen+=1;
                if seen>20000{return true}
                if !unique.insert(rel){continue}
                let Ok(f)=r.file(rel)else{continue};
                let Some(m)=plain(&f.full)else{continue};
                if !m.is_file()||m.len()==0||m.len()>(MIB/2)as u64{continue}
                bytes+=m.len();
                if bytes>32*MIB as u64||found(f,&m){return true}
            }
            return false
        }
    }
    let mut pending=vec![r.dir.clone()];
    while let Some(dir)=pending.pop(){
        if !files::directory(&dir).unwrap_or(false){continue}
        let Ok(entries)=fs::read_dir(dir)else{continue};
        for e in entries.flatten(){
            seen+=1;
            if seen>20000{return true}
            let Ok(n)=e.file_name().into_string()else{continue};
            if !r.allowed(&n){continue}
            let full=e.path();
            if r.remote&&path::visible(&full).is_err(){continue}
            let Some(m)=plain(&full)else{continue};
            if m.is_dir(){pending.push(full);continue}
            if !m.is_file(){continue}
            if contents{
                if m.len()==0||m.len()>(MIB/2)as u64{continue}
                count+=1;
                bytes+=m.len();
                if count>1500||bytes>32*MIB as u64{return true}
            }
            let Ok(relative)=full.strip_prefix(&r.dir)else{continue};
            let rel=relative.to_string_lossy().replace('\\',"/");
            if found(File{rel,full},&m){return true}
        }
    }
    false
}
