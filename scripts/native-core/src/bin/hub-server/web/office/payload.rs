use super::*;
fn key(v:&Value)->Option<&str>{
    v.as_str().filter(|s|s.len()==64&&s.bytes().all(|n|n.is_ascii_hexdigit()&&!n.is_ascii_uppercase()))
}
// Read only the requested representation. Keep no document bundles in long-lived memory.
pub(super) fn load(kind:&str,gz:bool,tags:&str)->Option<(String,Option<Bytes>)>{
    let root=std::env::current_dir().ok()?;
    let dir=if root.join("vendor").is_dir(){root.join("vendor/office")}
        else{root.join("node_modules/.office-editors/bundles")};
    if !disk::directory(&dir).ok()?{return None}
    let index:Value=serde_json::from_slice(&disk::read(&dir.join("v2.json"),4096).ok()??).ok()?;
    let entry=&index[kind];
    let raw=key(&entry["raw"])?;
    let (id,ext)=if gz{(key(&entry["gzip"])?,".js.gz")}else{(raw,".js")};
    let path=dir.join(format!("{id}{ext}"));
    let tag=format!("W/\"{raw}\"");
    if tags.split(',').map(str::trim).any(|v|v=="*"||v.trim_start_matches("W/")==&tag[2..]){
        if !path.symlink_metadata().ok()?.is_file(){return None}
        return Some((tag,None))
    }
    let data=disk::read(&path,64<<20).ok()??;
    if data.is_empty()||hex(&Sha256::digest(&data))!=id{return None}
    Some((tag,Some(data.into())))
}
