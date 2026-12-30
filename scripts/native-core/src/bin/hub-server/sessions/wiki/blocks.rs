use super::*;
use std::{path::Path,sync::LazyLock};
use sha2::{Digest,Sha256};
use regex::Regex;
pub(super) fn hash(body:&str)->String{crate::hex(&Sha256::digest(body.as_bytes()))}
pub(super) fn valid(key:&str)->bool{
    key.len()==64&&key.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase())
}
pub(super) fn load(dir:&Path,key:&str)->Result<String>{
    if !valid(key){return Err(IO)}
    let Some(V::String(s))=disk::File::open(dir.join(format!("{key}.json")))?.read()? else{return Err(IO)};
    if hash(&s)!=key{return Err(IO)}
    Ok(s)
}
pub(super) fn links(body:&str)->V{
    static RE:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\[\[([^\[\]\n]{1,80})\]\]").unwrap());
    let mut seen=HashSet::new();
    V::Array(RE.captures_iter(body).map(|m|m[1].trim().to_lowercase())
        .filter(|s|seen.insert(s.clone())).map(V::String).collect())
}
pub(super) fn pack(page:&mut V,dir:&Path,active:bool)->Result<()>{
    static RE:LazyLock<Regex>=LazyLock::new(||Regex::new(r"[\p{L}\p{N}_-]{2,40}").unwrap());
    if !active{
        let o=page.as_object_mut().ok_or(IO)?;
        o.remove("links");o.remove("terms");
    }
    if !page["body"].is_string()&&(!active||page["links"].is_array()&&page["terms"].is_array()){return Ok(())}
    let body=if let Some(V::String(s))=page.as_object_mut().ok_or(IO)?.remove("body"){
        let key=hash(&s);
        let f=disk::File::open(dir.join(format!("{key}.json")))?;
        if let Some(v)=f.read()?{if v!=s{return Err(IO)}}else{f.save(&json!(s))?}
        page["blob"]=V::String(key);
        s
    }else{load(dir,text(&page["blob"]))?};
    if active{
        let mut seen=HashSet::new();
        page["links"]=links(&body);
        page["terms"]=V::Array(RE.find_iter(&body.to_lowercase()).map(|m|m.as_str().to_owned())
            .filter(|s|seen.insert(s.clone())).take(160).map(V::String).collect());
    }
    Ok(())
}
