use super::*;
use crate::store::artifacts::{code_kind,code_stream};
pub(super) fn view(r:&Root,f:&File,q:&V,h:&HeaderMap)->Result<Response>{
    let m=plain(&f.full).ok_or_else(missing)?;
    if !m.is_file(){return Err(bad())}
    let file=crate::archive::file::checked(&f.full,m.len()).ok_or_else(denied)?;
    let ext=f.full.extension().and_then(|s|s.to_str()).unwrap_or("").to_ascii_lowercase();
    let mut kind=code_kind(&ext);
    if kind=="file"&&m.len()<=MIB as u64&&read::open(r,f).is_ok(){kind="text"}
    let info=json!({"ok":true,"kind":kind,"ext":ext,"name":f.full.file_name().and_then(|n|n.to_str()),
        "size":m.len(),"path":r.name(f)});
    if q["raw"]=="1"{
        code_stream(file,&info,h,q["download"]=="1").ok_or_else(io)
    }else{Ok(([("cache-control","no-store")],Json(info)).into_response())}
}
