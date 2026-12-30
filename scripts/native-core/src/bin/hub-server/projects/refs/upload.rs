use super::*;
pub(super) fn save(path:&Path,b:&V,remote:bool,token:&str)->Result<()>{
    let body=if let Some(value)=b.get("contentBase64"){
        if b.get("text").is_some(){return Err(bad())}
        let encoded=value.as_str().ok_or_else(bad)?;
        let raw=if encoded.starts_with("data:"){
            let (meta,raw)=encoded.split_once(',').ok_or_else(bad)?;
            if !meta.ends_with(";base64")||meta.len()>256{return Err(bad())}
            raw
        }else{encoded};
        STANDARD.decode(raw).map_err(|_|bad())?
    }else{b["text"].as_str().ok_or_else(bad)?.as_bytes().to_vec()};
    if body.len()>MAX{return Err(large())}
    if remote{download::private(path,&body,token)?}
    if let Some(old)=files::read(path,MAX).map_err(|_|bad())?{
        if old==body{return Ok(())}
        if remote{download::private(path,&old,token)?}
        return files::edit(path,&body,&old).map_err(|_|stale())
    }
    files::create(path,&body).map_err(|_|stale())
}
