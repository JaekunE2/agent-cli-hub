use super::*;
fn regular(p:&Path)->bool{
    let Ok(m)=p.symlink_metadata()else{return false};
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return false}
    }
    !m.is_symlink()
}
pub(super) fn input(name:&str,limit:usize)->Result<Vec<u8>>{
    let p=std::path::absolute(name).map_err(|_|BAD)?;
    if !p.is_file()||!p.ancestors().all(regular)||p.iter().any(|s|{
        let v=s.to_string_lossy().to_ascii_lowercase();
        v.starts_with('.')||matches!(&*v,"credentials"|"auth.json"|"id_rsa"|"id_ed25519")||
            [".env",".pem",".key",".pfx",".p12"].iter().any(|x|v.ends_with(x))
    }){return Err("원본이 안전한 일반 파일인지 확인하세요.".into())}
    let mut b=Vec::new();
    fs::File::open(p).map_err(|_|BAD)?.take(limit as u64+1).read_to_end(&mut b).map_err(|_|BAD)?;
    if b.len()>limit{return Err("전송할 파일이 너무 큽니다.".into())}
    Ok(b)
}
pub(super) async fn display(c:&Client,a:&Args,mut r:reqwest::Response)->Result<()>{
    let ok=r.status().is_success();
    let mime=r.headers().get("content-type").and_then(|v|v.to_str().ok()).unwrap_or("").to_owned();
    let mut bytes=Vec::new();
    while let Some(chunk)=r.chunk().await.map_err(|_|BAD)?{
        if bytes.len()+chunk.len()>8<<20{return Err("기기 응답이 너무 큽니다.".into())}
        bytes.extend_from_slice(&chunk)
    }
    if ok&&matches!(mime.as_str(),"image/jpeg"|"image/png"){
        let ext=if mime=="image/png"{"png"}else{"jpg"};
        let path=if a.has("out"){PathBuf::from(a.need("out")?)}else{
            std::env::temp_dir().join(format!("phone-{}.{}",std::process::id(),ext))
        };
        if !path.extension().is_some_and(|e|e.eq_ignore_ascii_case(ext))||
            !std::path::absolute(&path).map_err(|_|BAD)?.ancestors().skip(1).all(regular){return Err(BAD.into())}
        fs::OpenOptions::new().write(true).create_new(true).open(&path)
            .and_then(|mut f|std::io::Write::write_all(&mut f,&bytes)).map_err(|_|"새 이미지 경로를 지정하세요.")?;
        println!("{}",json!({"ok":true,"path":path}));
        return Ok(())
    }
    let s=c.sanitized(std::str::from_utf8(&bytes).map_err(|_|BAD)?);
    let out:String=s.chars().filter(|c|!c.is_control()||matches!(c,'\n'|'\t')).collect();
    if !ok{return Err(out.chars().take(320).collect())}
    println!("{out}");Ok(())
}
