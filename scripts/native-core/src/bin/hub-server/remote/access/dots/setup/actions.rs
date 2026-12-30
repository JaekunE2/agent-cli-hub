use super::*;
fn account(b:&V)->Result<V>{
    let selected=text(&b["codexHome"]);
    profiles::accounts()?.into_iter().find(|v|if selected.is_empty(){v["isDefault"]==true}else{v["codexHome"]==selected})
        .ok_or(INVALID)
}
pub(in super::super) fn run(h:&Hub,op:&str,b:&V)->Result<V>{
    if !b.is_object()||!h.host.launch&&op=="login"{return Err(INVALID)}
    match op{
        "login"=>login(h,account(b)?),
        "mcp-register"=>mcp::register(&account(b)?,b),
        "install"=>install(),
        _=>Err(INVALID)
    }
}
fn login(h:&Hub,a:V)->Result<V>{
    use crate::launch::{child_env,start_pty,terminal_id};
    if *h.stop.borrow(){return Err(CHANGED)}
    let path=profiles::checked(text(&a["codexHome"]))?;
    files::ensure(&path).map_err(|_|IO)?;
    let id=terminal_id().map_err(|_|IO)?;
    let mut body=crate::store::link::resolve("codex",json!(["login"])).map_err(|_|LOGIN)?;
    let mut vars=child_env(&id,"cmd","default",h.port).map_err(|_|IO)?;
    vars["CODEX_HOME"]=json!(path);
    let cwd=profiles::user()?;
    body["id"]=id.into();
    body["env"]=vars;
    body["cwd"]=json!(cwd);
    body["meta"]=json!({"kind":"cmd","title":format!("Dot 로그인 · {}",text(&a["label"])),
        "spawnedAt":now(),"cwd":cwd});
    let term=tokio::runtime::Handle::current().block_on(start_pty(h,body)).map_err(|_|LOGIN)?;
    Ok(json!({"ok":true,"term":term}))
}
fn install()->Result<V>{
    static INSTALL:Mutex<()>=Mutex::new(());
    let _lease=INSTALL.try_lock().map_err(|_|CHANGED)?;
    const SPEC:&str="chatgpt-dot-cli[mcp] @ git+https://gitlab.com/aa22396584/chatgpt-dot-cli.git@v0.2.6";
    let mut c=Command::new(uv()?);
    ssh::run::isolate(&mut c);
    c.env_remove("SSH_AUTH_SOCK").env("GIT_TERMINAL_PROMPT","0").current_dir(profiles::user()?);
    if let Some(path)=env::var_os("PATH"){c.env("PATH",path);}
    c.args(["tool","install","--force",SPEC]);
    ssh::run::prepared(c,None,120,1<<20).map_err(|_|(Code::BAD_GATEWAY,"Dots CLI 설치에 실패했습니다."))?;
    let state=status()?;
    if state["steps"][1]["done"]!=true||state["steps"][2]["done"]!=true{return Err(IO)}
    Ok(json!({"ok":true,"output":"설치 완료","status":state}))
}
