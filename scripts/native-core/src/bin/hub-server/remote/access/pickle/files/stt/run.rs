use super::*;
pub(super) fn process(h:&Hub,f:&V,cfg:&V)->Result<()>{
    if mode(cfg)=="off"{return set(f,json!({"status":"off","at":iso()}))}
    let id=text(&f["id"]);
    if !id.starts_with('F')||id.len()<2||!id[1..].bytes().all(|c|c.is_ascii_digit()){return Err(INVALID)}
    let original=checked::absolute(text(&f["path"])).map_err(|_|DENY)?;
    if !original.starts_with(root()?.join("files"))||!trusted(&original)||
       !checked::directory(original.parent().ok_or(IO)?).unwrap_or(false){return Err(DENY)}
    let ccd=std::env::current_exe().map_err(|_|IO)?.with_file_name(format!("ccd{}",std::env::consts::EXE_SUFFIX));
    if !trusted(&ccd){return Err(IO)}
    let dir=root()?.join("stt");
    let work=dir.join(id);
    let out=work.join("out");
    let input=work.join("in");
    for d in [&dir,&work,&out,&input]{checked::ensure(d).map_err(|_|IO)?}
    let name=original.file_name().and_then(|n|n.to_str()).ok_or(INVALID)?;
    let tr=out.join(format!("{name}.txt"));
    if trusted(&tr){return done(f,&tr)}
    let audio=input.join(name);
    let args=plan::args(cfg,&audio,&input,&out)?;
    let body=checked::read(&original,MAX).map_err(|_|IO)?.ok_or(ABSENT)?;
    if Some(body.len()as u64)!=f["size"].as_u64(){return Err(COLLISION)}
    if checked::create(&audio,&body).is_err()&&checked::read(&audio,MAX).map_err(|_|IO)?.as_ref()!=Some(&body){
        return Err(COLLISION)
    }
    drop(body);
    set(f,json!({"status":"running","at":iso(),"output":tr}))?;
    let mut cmd=Command::new(ccd);
    ssh::run::isolate(&mut cmd);
    cmd.args(args).env_remove("SSH_AUTH_SOCK").env("CCD_PORT",h.port.to_string())
        .env("HUB_DIR",std::env::current_dir().map_err(|_|IO)?).env("HF_HUB_OFFLINE","1")
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    if let Some(path)=std::env::var_os("PATH"){cmd.env("PATH",path);}
    if !cmd.status().is_ok_and(|s|s.success()){return Err(IO)}
    done(f,&tr)
}
