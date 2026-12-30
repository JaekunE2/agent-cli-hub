use super::*;
pub(in crate::plugins::calls::job) async fn run(day:&str,name:&str)->Result<()>{
    let key=day.to_owned();
    let setup=&cfg()?[name];
    task(move||{
        let words=rows(&setup["command"]);
        if words.is_empty()||words.len()>64{return Err(BAD)}
        let program=match text(&words[0]){
            "python"|"python3"=>python(setup)?,
            "ssh" if cfg!(windows)=>PathBuf::from(std::env::var_os("SystemRoot").ok_or(BAD)?).join("System32/OpenSSH/ssh.exe"),
            s=>files::absolute(s).map_err(|_|BAD)?
        };
        let mut cmd=checked(&program)?;
        let root=std::env::current_dir().map_err(|_|IO)?;
        let audio=if cfg()?["source"]["type"]=="drive"{drive::path(&key)?}
            else{paths::local()?.join(&key).to_string_lossy().into_owned()};
        let out=paths::dir("transcripts")?.join(&key);
        paths::ensure(&out)?;
        if let Some(dir)=setup["cwd"].as_str(){
            let dir=files::absolute(dir).map_err(|_|BAD)?;
            if !paths::exists(&dir)?{return Err(BAD)}
            cmd.current_dir(dir);
        }
        for arg in &words[1..]{
            let input=arg.as_str().ok_or(BAD)?;
            if input.len()>8192||input.contains('\0'){return Err(BAD)}
            cmd.arg(input.replace("{date}",&key).replace("{audioDir}",&audio)
                .replace("{outDir}",&out.to_string_lossy()).replace("{hub}",&root.to_string_lossy())
                .replace("{ccd}",&ccd()?.to_string_lossy()));
        }
        if !cmd.status().map_err(|_|FAIL)?.success(){return Err(FAIL)}
        Ok(())
    }).await
}
