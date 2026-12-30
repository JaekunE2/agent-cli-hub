use super::*;
use std::{io::Write,sync::mpsc,process::{Command,Stdio},env};
use base64::{Engine,engine::general_purpose::STANDARD};
mod encode;
type Job=tokio::task::JoinHandle<Result<Vec<u8>>>;
pub(super) type Capture=Option<Job>;
pub fn encoder()->Option<PathBuf>{
    let root=PathBuf::from(env::var_os("LOCALAPPDATA")?).join("ms-playwright");
    std::fs::read_dir(root).ok()?.flatten().filter_map(|d|{
        let v=d.file_name().to_str()?.strip_prefix("ffmpeg-")?.parse::<u32>().ok()?;
        let exe=d.path().join("ffmpeg-win64.exe");
        crate::history::files::plain(&exe).filter(|m|m.is_file()).map(|_|(v,exe))
    }).max_by_key(|(v,_)|*v).map(|(_,exe)|exe)
}
impl Player{
    pub async fn record(&mut self)->Result<()>{
        let path=encoder().ok_or(StatusCode::NOT_IMPLEMENTED)?;
        let (tx,rx)=mpsc::sync_channel(4);
        let (ready,ok)=tokio::sync::oneshot::channel();
        let job=tokio::task::spawn_blocking(move||encode::process(path,rx,ready));
        ok.await.map_err(|_|IO)?;
        self.browser.capture=Some(tx);
        self.movie=Some(job);
        self.browser.tab("Page.startScreencast",json!({"format":"jpeg","quality":72,
            "maxWidth":960,"maxHeight":640,"everyNthFrame":2})).await.map_err(|_|IO)?;
        Ok(())
    }
    pub async fn finish(&mut self,id:&str)->Result<bool>{
        let Some(job)=self.movie.take()else{return Ok(false)};
        let _=self.browser.tab("Page.stopScreencast",json!({})).await;
        self.browser.capture=None;
        let bytes=job.await.map_err(|_|IO)??;
        let (key,id,entry)=(self.key.clone(),id.to_owned(),self.entry.clone());
        tokio::task::spawn_blocking(move||reports::video::save(&key,&id,&entry,&bytes)).await.map_err(|_|IO)??;
        Ok(true)
    }
}
