use super::*;
use std::{process::{Command,Stdio},time::{Duration,Instant}};

pub(super) const SETUP_CMD:&str="npm --prefix hub run skill:setup";
static PROBE_CACHE:Mutex<Option<(Instant,Option<PathBuf>,bool,String)>>=Mutex::new(None);

fn extra_bin_dirs()->Vec<PathBuf>{
    let mut dirs=vec![];
    if let Some(home)=std::env::var_os("USERPROFILE").or_else(||std::env::var_os("HOME")).map(PathBuf::from){
        dirs.push(home.join(".local").join("bin"));
        dirs.push(home.join(".cargo").join("bin"));
    }
    dirs
}

pub(super) fn find_exe(name:&str)->Option<PathBuf>{
    let mut dirs:Vec<PathBuf>=std::env::var_os("PATH")
        .map(|p|std::env::split_paths(&p).filter(|d|d.is_absolute()).collect())
        .unwrap_or_default();
    for d in extra_bin_dirs(){if d.is_absolute()&&!dirs.contains(&d){dirs.push(d)}}
    let candidates:[String;4]=if cfg!(windows){
        [format!("{name}.exe"),format!("{name}.cmd"),format!("{name}.bat"),name.to_owned()]
    }else{
        [name.to_owned(),name.to_owned(),name.to_owned(),name.to_owned()]
    };
    for d in dirs{
        if !files::directory(&d).unwrap_or(false){continue}
        for c in &candidates{
            let p=d.join(c);
            if crate::history::files::plain(&p).is_some_and(|m|m.is_file()){return Some(p)}
        }
    }
    None
}

pub(super) fn find_uv()->Option<PathBuf>{find_exe("uv")}
pub(super) fn find_uvx()->Option<PathBuf>{find_exe("uvx")}

fn check_skillevaluator(uvx:Option<&Path>)->(bool,String){
    let Some(exe)=uvx else{return (false,"uvx_missing".into())};
    if let Ok(guard)=PROBE_CACHE.lock(){
        if let Some((at,ref cached_exe,ok,ref reason))=*guard{
            if cached_exe.as_deref()==Some(exe)&&at.elapsed()<Duration::from_secs(15){
                return (ok,reason.clone())
            }
        }
    }
    let mut cmd=Command::new(exe);
    cmd.env_clear().env("UV_OFFLINE","1").env("PYTHONUTF8","1")
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
        .args(["--offline","--python","3.13","--from","skillevaluator==1.5.0","skillevaluator","--version"]);
    for key in ["PATH","HOME","USERPROFILE","TEMP","TMP","SystemRoot","LOCALAPPDATA","APPDATA","UV_CACHE_DIR","WINDIR","PATHEXT","COMSPEC"]{
        if let Some(v)=std::env::var_os(key){cmd.env(key,v);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let (ok,reason)=match cmd.spawn(){
        Err(_)=>(false,"uvx_missing".to_owned()),
        Ok(mut child)=>{
            let deadline=Instant::now()+Duration::from_secs(8);
            loop{
                match child.try_wait(){
                    Ok(Some(st)) if st.success()=>break (true,String::new()),
                    Ok(Some(_))=>break (false,"skillevaluator_not_cached".to_owned()),
                    Err(_)=>break (false,"skillevaluator_not_cached".to_owned()),
                    Ok(None)=>{
                        if Instant::now()>deadline{
                            let _=child.kill();
                            let _=child.wait();
                            break (false,"timeout".to_owned())
                        }
                        std::thread::sleep(Duration::from_millis(50));
                    }
                }
            }
        }
    };
    if let Ok(mut guard)=PROBE_CACHE.lock(){
        *guard=Some((Instant::now(),Some(exe.to_owned()),ok,reason.clone()));
    }
    (ok,reason)
}

pub(super) fn load_config(root:&Path)->(String,String){
    let Ok((_,m))=object(root.join("manifest.json")) else{return ("merged".into(),String::new())};
    let sc=&m["skillCheck"];
    let runner=match s(sc,"runner"){
        r@("merged"|"auto"|"skillevaluator"|"local"|"creator"|"cli"|"api")=>r,
        _=>"auto"
    };
    let cli=match s(sc,"cli"){
        c@("claude"|"codex"|"agy"|"local")=>c,
        _=>""
    };
    (runner.to_owned(),cli.to_owned())
}

pub(super) fn save_config(root:&Path,b:&V)->R<V>{
    let runner=s(b,"runner");
    if !matches!(runner,"merged"|"auto"|"skillevaluator"|"local"|"creator"|"cli"|"api"){return Err(BAD)}
    if runner=="creator"&&!super::creator::ready(){return Err(BAD)}
    if runner=="skillevaluator" && probe(root)["skillevaluatorReady"]!=true{return Err(BAD)}

    let (f,mut m)=object(root.join("manifest.json"))?;
    let mut cfg=super::options::parse(b)?;
    if runner=="api"&&cfg["cli"]!="local"||runner=="cli"&&!matches!(s(&cfg,"cli"),"codex"|"claude"|"agy"){return Err(BAD)}
    if cfg["cli"]=="local"{super::api::target(&cfg)?;}
    cfg["runner"]=json!(runner);

    m["skillCheck"]=cfg.clone();
    f.save(&m)?;
    Ok(json!({"ok":true,"skillCheck":cfg,"env":probe(root)}))
}

pub(super) fn probe(root:&Path)->V{
    let uv=find_uv();
    let uvx=find_uvx();
    let (ready,reason)=check_skillevaluator(uvx.as_deref());
    let (runner,cli)=load_config(root);
    let installed=|name:&str|crate::store::link::resolve(name,json!([])).is_ok();
    let (claude,codex,agy)=(installed("claude"),installed("codex"),installed("agy"));
    let cfg=object(root.join("manifest.json")).map(|(_,m)|m["skillCheck"].clone()).unwrap_or_default();
    let mut available=vec!["merged","auto","local"];
    let apis=super::api::list();
    if claude||codex||agy{available.push("cli")}
    if !apis.is_empty(){available.push("api")}
    if ready{available.push("skillevaluator")}
    if super::creator::ready(){available.push("creator")}
    let runner=if runner=="skillevaluator"&&!ready{"local".to_owned()}else{runner};
    json!({
        "ok":true,
        "uv":uv.as_ref().map(|p|p.to_string_lossy().into_owned()),
        "uvx":uvx.as_ref().map(|p|p.to_string_lossy().into_owned()),
        "skillevaluatorReady":ready,
        "reason":reason,
        "setupCmd":SETUP_CMD,
        "runner":runner,
        "threshold":cfg["threshold"],"guide":s(&cfg,"guide"),
        "cli":cli,"apis":apis,"serverId":s(&cfg,"serverId"),"model":s(&cfg,"model"),"instructions":crate::redaction::clean(s(&cfg,"instructions"),""),"rules":cfg["rules"],
        "availableRunners":available,
        "clis":{"claude":claude,"codex":codex,"agy":agy}
    })
}
