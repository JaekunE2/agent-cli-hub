use super::*;
pub(super) mod pack;
use std::{fs::File,io::Read,path::Path};
use sha2::{Digest,Sha256};

fn unpack(key:&str,budget:usize)->Option<Vec<String>>{
    if key.len()!=64||!key.bytes().all(|b|b.is_ascii_hexdigit()){return None}
    let dir=Path::new("data/projects.json.chats");
    if !crate::settings::check(dir,true).ok()?{return None}
    let path=dir.join(format!("{key}.json"));
    let meta=crate::history::files::plain(&path)?;
    if !meta.is_file()||meta.len()>budget as u64{return None}
    let mut bytes=Vec::new();
    File::open(path).ok()?.take(meta.len()+1).read_to_end(&mut bytes).ok()?;
    if bytes.len() as u64!=meta.len()||crate::hex(&Sha256::digest(&bytes))!=key{return None}
    serde_json::from_slice(&bytes).ok()
}
pub(super) fn read(c:&V,budget:&mut usize,relay:bool)->Option<V>{
    let list=c["messages"].as_array()?;
    let values=if let Some(key)=c.get("bodyRef"){
        let items=unpack(key.as_str()?,*budget)?;
        if items.len()!=list.len(){return None}
        Some(items)
    }else{None};
    let mut out=pick(c,"id sessionId agent title createdAt updatedAt model effort");
    if !relay{out["account"]=c["account"].clone();out["cwd"]=c["cwd"].clone()}
    if c["isolation"].is_object(){
        let iso=&c["isolation"];
        out["isolation"]=pick(iso,"kind closed appliedHead retained");
        if !relay&&iso["closed"]==true&&iso["archivedPath"].is_string(){
            out["isolation"]["archivedPath"]=iso["archivedPath"].clone();
        }
    }
    out["messages"]=V::Array(list.iter().enumerate().map(|(i,m)|{
        let mut row=pick(m,"id role ts error agent model requestId truncated");
        let raw=if let Some(items)=&values{&items[i]}else{m["text"].as_str()?};
        *budget=budget.checked_sub(raw.len())?;
        row["text"]=json!(raw);
        if m["turn"].is_object(){row["turn"]=receipt(&m["turn"])}
        Some(row)
    }).collect::<Option<_>>()?);
    Some(out)
}
