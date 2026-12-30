use super::*;
mod launch;
pub(super) async fn run(day:&str,records:Vec<V>)->Result<()>{
    if cfg()?["stt"]["type"]=="command"{return execute::custom(day,"stt").await}
    let (audio,out)=task(||{
        let dir=std::env::current_dir().map_err(|_|IO)?.join(ROOT);
        paths::ensure(&dir)?;
        Ok((tempfile::tempdir_in(&dir).map_err(|_|IO)?,tempfile::tempdir_in(&dir).map_err(|_|IO)?))
    }).await?;
    let mut files_to_write=vec![];
    let mut bytes=0;
    for r in &records{
        if r["transcript"].is_string(){continue}
        let name=text(&r["name"]);
        if !paths::audio(name){return Err(BAD)}
        let target=audio.path().join(name);
        let remote=if cfg()?["source"]["type"]=="drive"{Some(drive::audio(day,name).await?)}else{None};
        let relative=PathBuf::from(day).join(name);
        bytes+=task(move||{
            let data=match remote{
                Some(data)=>data,
                None=>{
                    let p=paths::local()?.join(relative);
                    if !paths::exists(p.parent().ok_or(BAD)?)?{return Err(BAD)}
                    files::read(&p,MAX).map_err(|_|LIMIT)?.ok_or(IO)?
                }
            };
            files::create(&target,&data).map_err(|_|IO)?;
            Ok(data.len())
        }).await?;
        if bytes>512*1024*1024{return Err(LIMIT)}
        files_to_write.push(format!("{name}.txt"));
    }
    let date=day.to_owned();
    task(move||{
        launch::run(audio.path(),out.path())?;
        let dest=paths::dir("transcripts")?.join(date);
        paths::ensure(&dest)?;
        for name in files_to_write{
            let content=paths::body(&out.path().join(&name),4*1024*1024)?.ok_or(IO)?;
            files::create(&dest.join(name),content.as_bytes()).map_err(|_|CONFLICT)?;
        }
        Ok(())
    }).await
}
