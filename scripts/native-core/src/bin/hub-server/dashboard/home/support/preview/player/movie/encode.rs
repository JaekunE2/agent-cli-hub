use super::*;
pub(super) fn process(path:PathBuf,rx:mpsc::Receiver<String>,ready:tokio::sync::oneshot::Sender<()>)->Result<Vec<u8>>{
    let dir=tempfile::tempdir().map_err(|_|IO)?;
    let out=dir.path().join("preview.webm");
    let mut cmd=Command::new(path);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child=cmd.current_dir(dir.path()).args(["-hide_banner","-loglevel","error","-nostats","-nostdin",
        "-f","image2pipe","-r","6","-c:v","mjpeg","-i","pipe:0","-an","-threads","1",
        "-vf","scale=960:640:force_original_aspect_ratio=decrease,pad=960:640:(ow-iw)/2:(oh-ih)/2,format=yuv420p",
        "-c:v","libvpx-vp9","-deadline","realtime","-cpu-used","8","-b:v","600k","-fs","31000000","-f","webm"])
        .arg(&out).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_|IO)?;
    let saved=(||{
        let mut input=child.stdin.take().ok_or(IO)?;
        ready.send(()).map_err(|_|IO)?;
        let mut last=Instant::now();
        let mut prev=vec![];
        for frame in rx{
            let n=(last.elapsed().as_millis()*6/1000).min(12);
            if n==0&&!prev.is_empty(){continue}
            for _ in 0..n{input.write_all(&prev).map_err(|_|IO)?}
            prev=STANDARD.decode(frame).map_err(|_|IO)?;
            last=Instant::now();
        }
        if prev.is_empty(){return Err(IO)}
        for _ in 0..4{input.write_all(&prev).map_err(|_|IO)?}
        Ok(())
    })();
    let exit=child.wait().map_err(|_|IO)?;
    saved?;
    if !exit.success(){return Err(IO)}
    let data=crate::library::files::read(&out,32<<20).map_err(|_|IO)?.ok_or(IO)?;
    if !data.starts_with(&[0x1a,0x45,0xdf,0xa3]){return Err(IO)}
    Ok(data)
}
