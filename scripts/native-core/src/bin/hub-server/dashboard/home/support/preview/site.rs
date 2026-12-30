use super::*;
use std::path::Path;
pub(super) mod plan;

fn mime(path:&Path)->Option<&'static str>{
    Some(match path.extension()?.to_str()?.to_ascii_lowercase().as_str(){
        "html"=>"text/html; charset=utf-8","js"|"mjs"=>"text/javascript; charset=utf-8",
        "css"=>"text/css; charset=utf-8","jpeg"|"jpg"=>"image/jpeg","png"=>"image/png",
        "ico"=>"image/x-icon","webp"=>"image/webp","gif"=>"image/gif","svg"=>"image/svg+xml","woff2"=>"font/woff2",
        _=>return None
    })
}
pub(super) fn asset(dir:&Path,name:&str)->Option<(&'static str,Vec<u8>)>{
    if name.len()>2048{return None}
    let mut p=dir.to_owned();
    for k in name.split('/'){
        if k.is_empty()||k.starts_with(['.',' '])||k.ends_with(['.',' '])||k.contains(['/', '\\',':','?','#','<','>','*','|','"'])||
            k.chars().any(char::is_control)||matches!(k.to_lowercase().as_str(),"node_modules"|"data"|"uploads"|"target"){return None}
        p.push(k)
    }
    let ty=mime(&p)?;
    crate::library::files::directory(p.parent()?).ok()?.then_some(())?;
    let bytes=crate::library::files::read(&p,16<<20).ok()??;
    Some((ty,bytes))
}
pub(super) fn binding(dir:&Path)->Result<V>{
    if dir.parent().is_none(){return Err(BAD)}
    crate::workspace::folder::inspect(dir.to_str().ok_or(BAD)?).ok_or(StatusCode::FORBIDDEN)
}
pub(super) fn setup(b:&V,terms:&[V])->Result<V>{
    let ready=crate::browser::executable().is_some();
    let mut info=json!({"ready":ready,"commands":[],"static":true,"record":player::encoder().is_some(),"dynamic":true});
    if !ready{info["reason"]="검증용 Chromium 또는 Edge가 필요합니다.".into()}
    if b["suggest"]==true{
        let dir=scope::resolve(b,terms)?.dir;
        binding(&dir)?;
        info["plan"]=plan::load(&dir)?;
    }
    Ok(info)
}
