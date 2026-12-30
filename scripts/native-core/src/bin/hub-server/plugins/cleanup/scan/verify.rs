use super::*;
use sha2::{Digest,Sha256};

fn signature(mut todo:Vec<PathBuf>)->Result<String>{
    let mut hash=Sha256::new();
    let mut left=100000usize;
    while let Some(path)=todo.pop(){
        left=left.checked_sub(1).ok_or(INVALID)?;
        if !files::directory(path.parent().ok_or(INVALID)?).map_err(|_|INVALID)?{return Err(INVALID)}
        let m=crate::history::files::plain(&path).ok_or(INVALID)?;
        let stamp=m.modified().map_err(|_|INVALID)?.duration_since(std::time::UNIX_EPOCH).map_err(|_|INVALID)?;
        hash.update(json!([path.to_str().ok_or(INVALID)?,m.is_dir(),m.len(),stamp.as_nanos().to_string()]).to_string());
        if m.is_dir(){
            let start=todo.len();
            for child in std::fs::read_dir(path).map_err(|_|INVALID)?{
                if todo.len()>=left{return Err(INVALID)}
                todo.push(child.map_err(|_|INVALID)?.path())
            }
            todo[start..].sort();
        }
    }
    Ok(crate::hex(&hash.finalize()))
}

pub(in crate::plugins::cleanup) fn proof(file:&FsPath,level:&str)->Result<String>{
    let items=File::open(file)?.read()?.ok_or(INVALID)?;
    let mut selected=vec![];
    for row in rows(&items).iter().filter(|v|v["level"]==level){
        let path=files::absolute(text(&row["path"])).map_err(|_|INVALID)?;
        selected.push(path);
    }
    if selected.is_empty(){return Err(INVALID)}
    signature(selected)
}
pub(in crate::plugins::cleanup) fn move_set(c:&V,path:&V,level:&str,expected:Option<&V>)->Result<V>{
    let file=reports::file(text(&reports::name(path)),".json")?;
    if let Some(value)=expected{if *value!=proof(&file,level)?{return Err(INVALID)}}
    worker::call(c,false,&["move","--report",file.to_str().ok_or(IO)?,"--level",level])
}

pub(super) fn folders(v:&V)->Result<String>{
    let root=files::absolute(text(&v["root"])).map_err(|_|INVALID)?;
    if root.file_name().and_then(|v|v.to_str())!=Some(".hub-trash"){return Err(INVALID)}
    signature(rows(&v["days"]).iter().map(|d|root.join("stage2").join(text(d))).collect())
}
