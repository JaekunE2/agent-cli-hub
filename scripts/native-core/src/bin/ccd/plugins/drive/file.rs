use super::*;
mod upload;
pub(super) use upload::put as upload;
const IO:&str="드라이브 파일을 확인하세요. 기존 파일은 유지했습니다.";
const MIB:u64=1024*1024;
pub(super) async fn read(c:&Client,a:&Args,drive:&str,path:&str)->Result<()>{
    let mut stream=c.drive_file(drive,path,false).send().await.map_err(|_|IO)?;
    if stream.status()!=reqwest::StatusCode::OK{return Err(IO.into())}
    if a.pos(1)=="cat"{return cat(a,stream).await}
    let mut target=std::path::absolute(a.pos(3)).map_err(|_|IO)?;
    if target.is_dir(){
        let name=Path::new(path).file_name().ok_or(IO)?;
        target.push(name)
    }
    let dir=target.parent().ok_or(IO)?;
    if !upload::valid(dir)||target.symlink_metadata().is_ok(){return Err(IO.into())}
    let mut temp=tempfile::NamedTempFile::new_in(dir).map_err(|_|IO)?;
    while let Some(chunk)=stream.chunk().await.map_err(|_|IO)?{
        temp.write_all(&chunk).map_err(|_|IO)?;
    }
    temp.as_file().sync_all().map_err(|_|IO)?;
    temp.persist_noclobber(&target).map_err(|_|IO)?;
    output(a,&json!({"local":target}),target.to_str().ok_or(IO)?);
    Ok(())
}

async fn cat(a:&Args,mut stream:reqwest::Response)->Result<()>{
    let flag=a.or("max","1M").to_ascii_uppercase();
    let n=flag.trim_end_matches('B');
    let (raw,mul)=match n.as_bytes().last(){
        Some(b'K')=>(&n[..n.len()-1],1024),Some(b'M')=>(&n[..n.len()-1],MIB),
        Some(b'G')=>(&n[..n.len()-1],MIB*1024),_=>(n,1),
    };
    let size=(raw.parse::<f64>().map_err(|_|IO)?*mul as f64) as usize;
    if !(1..=64*1024*1024).contains(&size){return Err("--max는 1B~64M 범위로 지정하세요.".into())}
    let mut bytes=vec![];
    while let Some(chunk)=stream.chunk().await.map_err(|_|IO)?{
        let keep=chunk.len().min(size-bytes.len());
        bytes.extend_from_slice(&chunk[..keep]);
        if keep<chunk.len(){eprintln!("[ccd] {size} B까지 표시했습니다.");break}
    }
    if bytes.contains(&0)&&!a.has("force"){return Err("바이너리 파일은 ccd drive get으로 받으세요.".into())}
    let visible:String=String::from_utf8_lossy(&bytes).chars()
        .filter(|ch|!ch.is_control()||matches!(ch,'\n'|'\t')).collect();
    output(a,&json!({"text":visible}),&visible);
    Ok(())
}
