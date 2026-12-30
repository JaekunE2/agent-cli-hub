use super::*;
use flate2::{Compression,write::GzEncoder};
use hmac::{Hmac,Mac,KeyInit};
use crate::library::files as disk;
use std::io::Write;

fn signer(token:&str,digest:&[u8])->Option<Hmac<Sha256>>{
    let mut mac=Hmac::<Sha256>::new_from_slice(token.as_bytes()).ok()?;
    mac.update(b"hub-ui-gzip-v1\0");
    mac.update(digest);
    Some(mac)
}
// The path is a known bundle slot, never a request parameter or the name of an uploaded file.
fn encode(file:&Asset,keys:&auth::Keys,slot:&str)->Option<Bytes>{
    let dir=std::env::current_dir().ok()?.join("data/ui-cache");
    let path=dir.join(slot);
    let stamp=||signer(&keys.token,&file.digest);
    let store=disk::ensure(&dir).is_ok();
    if store{
        if let Ok(Some(buf))=disk::read(&path,file.body.len()+32){
            if let Some((tag,data))=buf.split_at_checked(32){
                let mut mac=stamp()?;
                mac.update(data);
                if mac.verify_slice(tag).is_ok(){return Some(Bytes::from(buf).slice(32..))}
            }
        }
    }
    let mut gzip=GzEncoder::new(Vec::new(),Compression::new(5));
    gzip.write_all(&file.body).ok()?;
    let bytes=gzip.finish().ok()?;
    if bytes.len()>=file.body.len(){return None}
    if store{
        let mut mac=stamp()?;
        mac.update(&bytes);
        let mut signed=mac.finalize().into_bytes().to_vec();
        signed.extend_from_slice(&bytes);
        let _=disk::atomic(&path,&signed);
    }
    Some(bytes.into())
}

pub(super) async fn gzip(file:&Asset,keys:&Arc<auth::Keys>,header:&str)->Option<Bytes>{
    let slot=file.slot.as_ref()?;
    if file.body.len()<1024||!office::gzip(header){return None}
    let compressed=file.gzip.get_or_init(||async{
        let (file,keys,slot)=(file.clone(),keys.clone(),slot.clone());
        spawn_blocking(move||encode(&file,&keys,&slot)).await.ok().flatten()
    }).await;
    compressed.clone()
}
