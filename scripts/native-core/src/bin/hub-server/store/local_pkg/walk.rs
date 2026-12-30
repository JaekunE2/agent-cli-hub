use super::*;
use std::{collections::BTreeSet,time::SystemTime};

#[derive(Default,PartialEq)]
pub(super) struct Plan{
    pub dirs:BTreeSet<PathBuf>,
    pub files:Vec<(String,usize,SystemTime)>
}
fn skip(s:&str)->bool{
    matches!(s,".git"|".github"|"node_modules"|".venv"|"venv"|"__pycache__"|".pytest_cache"|"dist")
}
fn limit()->Fail{fail(Code::BAD_REQUEST,"로컬 패키지가 크기 한도를 넘었습니다.")}
pub(super) fn scan(src:&Path,folders:Option<&[String]>)->Result<Plan,Fail>{
    let mut plan=Plan::default();
    let mut pending=vec![];
    if let Some(names)=folders{
        for name in names.iter().filter(|s|!s.is_empty()){
            let rel=registry::relative(name).filter(|p|!p.as_os_str().is_empty()).ok_or_else(unsafe_path)?;
            if files::directory(&src.join(&rel)).map_err(|_|unsafe_path())?{pending.push(rel)}
        }
    }else{pending.push(PathBuf::new())}
    let mut seen=BTreeSet::new();
    let mut total=0;
    while let Some(rel)=pending.pop(){
        let dir=src.join(&rel);
        if !files::directory(&dir).map_err(|_|unsafe_path())?{return Err(changed())}
        if !seen.insert(dir.canonicalize().map_err(|_|unsafe_path())?){continue}
        if seen.len()>10000{return Err(limit())}
        if folders.is_some(){
            for p in rel.ancestors().filter(|p|!p.as_os_str().is_empty()){plan.dirs.insert(p.to_owned());}
        }
        for entry in fs::read_dir(dir).map_err(|_|unsafe_path())?{
            let entry=entry.map_err(|_|unsafe_path())?;
            let name=entry.file_name().into_string().map_err(|_|unsafe_path())?;
            if name.contains('\\')||registry::relative(&name).is_none(){return Err(unsafe_path())}
            let m=entry.path().symlink_metadata().map_err(|_|unsafe_path())?;
            if !crate::archive::file::plain(&m){return Err(unsafe_path())}
            let child=rel.join(&name);
            if m.is_dir(){
                if !skip(&name){pending.push(child)}
                if pending.len()>10000{return Err(limit())}
            }else if m.is_file()&&!name.to_ascii_lowercase().starts_with(".env"){
                if m.len()>(LIMIT-total) as u64||plan.files.len()>=4000{return Err(limit())}
                total+=m.len() as usize;
                for p in rel.ancestors().filter(|p|!p.as_os_str().is_empty()){plan.dirs.insert(p.to_owned());}
                let id=child.to_str().ok_or_else(unsafe_path)?.replace('\\',"/");
                plan.files.push((id,m.len() as usize,m.modified().map_err(|_|unsafe_path())?));
            }
        }
    }
    plan.files.sort_unstable_by(|a,b|a.0.encode_utf16().cmp(b.0.encode_utf16()));
    Ok(plan)
}
