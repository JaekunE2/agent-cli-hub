use super::*;
use sha2::{Digest,Sha256};
use std::io::{Read,Seek};

pub(super) const LIMIT:u64=32*1024*1024;

// Bind the evidence to the bytes the user inspected, including same-time rewrites.
pub(super) fn fingerprint(mut file:&fs::File)->Option<String>{
    let before=stream::version(file)?;
    let len=file.metadata().ok()?.len();
    if len>LIMIT{return None}
    file.rewind().ok()?;
    let mut hash=Sha256::new();
    let mut buf=[0u8;64*1024];
    let mut reader=(&mut file).take(len);
    while reader.limit()!=0{
        let n=reader.read(&mut buf).ok()?;
        if n==0{return None}
        hash.update(&buf[..n]);
    }
    file.rewind().ok()?;
    if stream::version(file)?!=before{return None}
    Some(crate::hex(&hash.finalize()))
}
pub(super) fn tag(file:&fs::File,digest:&str)->Option<String>{
    Some(format!("\"{}-{digest}\"",file.metadata().ok()?.len()))
}
pub(super) fn eligible(ext:&str)->bool{
    matches!(ext,"json"|"csv"|"tsv"|"png"|"html"|"htm")
}

// Callers already have a visible entry. Re-check the hide list on delayed reads.
pub(crate) fn content_sha256(sid:&str,path:&str)->Option<String>{
    if crate::history::policy::read()?.hidden.contains(sid)||!visible(&storage::read(sid).ok()?,path){return None}
    let (file,_)=metadata::inspect(&metadata::listed(sid,path).ok()?).ok()??;
    fingerprint(&file)
}

#[cfg(test)]
mod tests{
    use super::*;
    use std::io::Write;
    #[test]
    fn fingerprints_survive_metadata_collisions_without_moving_the_stream(){
        let mut f=tempfile::tempfile().unwrap();
        f.write_all(b"123").unwrap();
        let stamp=f.metadata().unwrap().modified().unwrap();
        let a=fingerprint(&f).unwrap();
        assert_eq!(a,crate::schedule::storage::digest(b"123"));
        assert_eq!(f.stream_position().unwrap(),0);
        f.write_all(b"124").unwrap();
        f.set_modified(stamp).unwrap();
        assert_ne!(Some(a),fingerprint(&f));
    }
}
