use super::*;
const MAX:u64=64*MIB;
#[path="../../../../../scheduler/archive/file.rs"]
mod files;
pub(super) fn valid(dir:&Path)->bool{
    dir.is_absolute()&&!dir.to_string_lossy().starts_with("\\\\")&&dir.ancestors().all(files::directory)
}
pub(in crate::plugins::drive) async fn put(c:&Client,a:&Args,drive:&str)->Result<()>{
    let mut records=vec![];
    for raw in &a.words[2..]{
        let path=std::path::absolute(raw).map_err(|_|IO)?;
        let name=path.file_name().and_then(|n|n.to_str()).ok_or(IO)?;
        if !valid(path.parent().ok_or(IO)?)||name.contains(':'){return Err(IO.into())}
        let size=path.symlink_metadata().map_err(|_|IO)?.len();
        if size>MAX{return Err("파일당 최대 64MB까지 올릴 수 있습니다.".into())}
        let data=files::read(&path,&json!({"size":size}),false).ok_or(IO)?;
        let to=a.get("to").trim_end_matches('/');
        let rel=if to.is_empty(){name.to_owned()}else{format!("{to}/{name}")};
        let mut request=c.drive_file(drive,&rel,true);
        if a.has("overwrite"){request=request.query(&[("overwrite","1")])}
        let mut response=request.body(data).send().await.map_err(|_|IO)?;
        if response.status()==reqwest::StatusCode::CONFLICT{
            return Err("같은 이름의 파일이 있습니다. 덮어쓰려면 --overwrite를 지정하세요.".into())
        }
        if !response.status().is_success(){return Err(IO.into())}
        let mut buf=vec![];
        while let Some(chunk)=response.chunk().await.map_err(|_|IO)?{
            if buf.len()+chunk.len()>65536{return Err(IO.into())}
            buf.extend_from_slice(&chunk);
        }
        let v:V=serde_json::from_slice(&buf).map_err(|_|IO)?;
        if !v["error"].is_null(){return Err(IO.into())}
        if !a.has("json"){println!("{}  {} B",rel,size)}
        records.push(v)
    }
    if a.has("json"){print(&V::Array(records))}
    Ok(())
}
