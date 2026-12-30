use super::*;
use std::io::{Read,Cursor};
use zip::{ZipArchive,ZipReadOptions};
const VERSION:&str="1.1.1.40";
pub(super) fn build()->Option<(&'static str,&'static str,&'static str)>{
    if !cfg!(windows){return None}
    match env::consts::ARCH{
        "x86_64"=>Some(("x64","x64","a4e0f429c03f7b768cf777ad25a55c10c1b82ff06d5cae4ac52925b7b19b16ec")),
        "x86"=>Some(("ia32","x86","2679625be012480b521bb64bf1f0a09cdbdc4a1ec676688e1699c5864d85c46a")),
        "aarch64"=>Some(("arm64","ARM64","04e8c0de3422ac664d02ee829119e518cd26976ea18f35d96dea3e8195a47e5b")),
        _=>None
    }
}
pub(super) fn path()->Result<PathBuf>{
    let arch=build().ok_or_else(bad)?.0;
    Ok(history::data()?.join(format!("tools/es-{VERSION}-{arch}/es.exe")))
}
pub(super) async fn fetch()->Result<PathBuf>{
    if let Some(p)=discover::candidate(){return Ok(p)}
    let (_,arch,hash)=build().ok_or_else(bad)?;
    let client=reqwest::Client::builder().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(15)).build().map_err(|_|io())?;
    let mut res=client.get(format!("https://www.voidtools.com/ES-{VERSION}.{arch}.zip"))
        .send().await.map_err(|_|io())?;
    if !res.status().is_success(){return Err(io())}
    let mut bytes=Vec::new();
    while let Some(chunk)=res.chunk().await.map_err(|_|io())?{
        if bytes.len()+chunk.len()>512*1024{return Err(io())}
        bytes.extend_from_slice(&chunk)
    }
    if digest(&bytes)!=hash{return Err(denied())}
    tokio::task::spawn_blocking(move||extract(bytes)).await.map_err(|_|io())?
}
#[cfg(test)] mod tests;
fn contents(bytes:Vec<u8>)->Result<Vec<u8>>{
    let mut zip=ZipArchive::new(Cursor::new(bytes)).map_err(|_|io())?;
    for i in 0..zip.len(){
        let opt=ZipReadOptions::default().enforce_header_consistency(true);
        let file=zip.by_index_with_options(i,opt).map_err(|_|io())?;
        if file.name().map_err(|_|io())?!="es.exe"||file.is_symlink(){continue}
        let mut data=Vec::new();
        file.take(2*MIB as u64+1).read_to_end(&mut data).map_err(|_|io())?;
        if data.len()>2*MIB||!data.starts_with(b"MZ"){return Err(io())}
        return Ok(data)
    }
    Err(io())
}
fn extract(bytes:Vec<u8>)->Result<PathBuf>{
    let data=contents(bytes)?;
    let p=path()?;
    files::ensure(&history::data()?.join("tools")).map_err(|_|io())?;
    files::ensure(p.parent().ok_or_else(io)?).map_err(|_|io())?;
    files::create(&p,&data).map_err(|_|io())?;
    Ok(p)
}
