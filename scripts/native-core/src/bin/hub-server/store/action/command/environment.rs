use super::*;
use crate::library::files;
fn invalid_env()->Fail{bad("앱 환경 설정 파일을 확인하세요.")}
fn key(name:&str)->bool{
    !name.is_empty()&&name.len()<=128&&name.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'_')
}
fn load(cwd:&Path,app:&V,hub:&Path)->Result<V,Fail>{
    let mut out=json!({});
    if let Some(bytes)=files::read(&cwd.join(".env"),128*1024).map_err(|_|invalid_env())?{
        for line in std::str::from_utf8(&bytes).map_err(|_|invalid_env())?.lines(){
            let Some((k,v))=line.trim().split_once('=')else{continue};
            if key(k.trim()){
                let v=v.trim();
                let val=if v.len()>=2&&v.starts_with(['\'','"'])&&v.as_bytes().first()==v.as_bytes().last(){&v[1..v.len()-1]}else{v};
                out[k.trim()]=json!(val);
            }
        }
    }
    for item in rows(&app["secretRefs"]){
        let name=text(item);
        if name.is_empty()||name.starts_with('.')||!name.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b)){
            return Err(invalid_env())
        }
        let data=disk::read(&hub.join("secrets").join(name),16384).ok_or_else(invalid_env)?;
        out[name.to_ascii_uppercase().replace(['.','-'],"_")]=json!(std::str::from_utf8(&data).map_err(|_|invalid_env())?.trim());
    }
    Ok(out)
}
mod apply;
pub(super) use apply::apply;
