use super::*;
use flate2::{read::MultiGzDecoder,write::GzEncoder,Compression};

fn transfer(mut input:impl Read,mut out:impl Write,size:u64,cancel:Option<&api::Cancel>)->Result<String>{
    let mut left=size;
    let mut hash=Sha256::new();
    let mut buf=[0u8;65536];
    loop{
        if cancel.is_some_and(api::Cancel::stopped){return Err(ERROR)}
        let n=input.read(&mut buf).map_err(|_|ERROR)?;
        if n==0{break}
        left=left.checked_sub(n as u64).ok_or(ERROR)?;
        hash.update(&buf[..n]);
        out.write_all(&buf[..n]).map_err(|_|ERROR)?;
    }
    if left!=0{return Err(ERROR)}
    Ok(crate::hex(&hash.finalize()))
}
fn verify(file:&fs::File,size:u64,digest:&str,cancel:Option<&api::Cancel>)->Result<()>{
    let actual=transfer(MultiGzDecoder::new(file),std::io::sink(),size,cancel)?;
    if actual!=digest{return Err(ERROR)}
    Ok(())
}
pub(super) fn copy(dir:&Path,src:&Source,cancel:Option<&api::Cancel>)->Result<V>{
    let local=src.agent=="local";
    if local{
        if !crate::structured::valid_id(&src.id)||src.path!=src.root.join("structured-chat").join(format!("{}.json",src.id)){
            return Err(ERROR)
        }
    }else if !files::valid(&src.id)||!matches!(src.agent,"codex"|"claude"|"agy")||
        src.path.extension().is_none_or(|s|s!="jsonl")||!src.path.to_string_lossy().contains(&src.id){return Err(ERROR)}
    src.file().ok_or(ERROR)?;
    let mut input=paths::open(&src.path)?;
    let meta=input.metadata().map_err(|_|ERROR)?;
    let size=meta.len();
    if size==0||meta.modified().ok()!=Some(src.mtime){return Err(ERROR)}
    let mut temp=tempfile::NamedTempFile::new_in(dir).map_err(|_|ERROR)?;
    let mut zip=GzEncoder::new(temp.as_file_mut(),Compression::new(3));
    let digest=transfer(&mut input,&mut zip,size,cancel)?;
    let f=zip.finish().map_err(|_|ERROR)?;
    f.sync_all().map_err(|_|ERROR)?;
    f.rewind().map_err(|_|ERROR)?;
    verify(f,size,&digest,cancel)?;
    let ext=if local{"json"}else{"jsonl"};
    let name=format!("{}-{}-{digest}.{ext}.gz",src.agent,src.id);
    let target=dir.join(&name);
    let m=files::plain(&src.path).ok_or(ERROR)?;
    if cancel.is_some_and(api::Cancel::stopped)||m.len()!=size||m.modified().ok()!=Some(src.mtime)||m.created().ok()!=meta.created().ok()||
        !dirs::directory(dir).unwrap_or(false){return Err(ERROR)}
    let compressed=match target.symlink_metadata(){
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>{
            temp.persist_noclobber(&target).map_err(|_|ERROR)?.metadata().map_err(|_|ERROR)?.len()
        }
        _=>{
            let f=paths::open(&target)?;
            verify(&f,size,&digest,cancel)?;
            f.metadata().map_err(|_|ERROR)?.len()
        }
    };
    Ok(json!({"name":name,"bytes":size,"compressed":compressed}))
}
