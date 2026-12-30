use super::*;
use std::{io::{BufRead,BufReader,Read,Write},process::{ChildStdin,Command,Stdio},sync::mpsc};
mod worker;
const ERR:&str="Codex 계정 요청에 실패했습니다. CLI 설치와 로그인을 확인하세요.";
pub(super) struct Client{
    tx:ChildStdin,rx:mpsc::Receiver<V>,seq:u64,expires:Instant
}
impl Client{
    fn send(&mut self,msg:V)->Result<()>{
        writeln!(self.tx,"{msg}").map_err(|_|ERR)
    }
    pub(super) fn call(&mut self,method:&str,params:V)->Result<V>{
        self.seq+=1;
        self.send(json!({"id":self.seq,"method":method,"params":params}))?;
        loop{
            let msg=self.rx.recv_timeout(self.expires.saturating_duration_since(Instant::now())).map_err(|_|ERR)?;
            if msg["id"]!=self.seq{continue}
            if msg["error"]["code"]== -32601{return Err("설치된 Codex CLI가 초기화 티켓 API를 지원하지 않습니다.")}
            if !msg["error"].is_null()||!msg["result"].is_object(){return Err(ERR)}
            return Ok(msg["result"].clone())
        }
    }
}
pub(super) fn open(home:PathBuf,email:&str)->Result<Client>{
    let spec=crate::store::link::resolve("codex",json!(["app-server"])).map_err(|_|ERR)?;
    let mut cmd=Command::new(text(&spec["cmd"]));
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.env_clear();
    for key in ["SystemRoot","WINDIR","COMSPEC","PATH","PATHEXT","HOME","USERPROFILE","TMP","TEMP",
        "APPDATA","LOCALAPPDATA","ProgramData","ProgramFiles","ProgramFiles(x86)","USERNAME","LANG",
        "HOMEDRIVE","HOMEPATH","USERDOMAIN","HTTP_PROXY","HTTPS_PROXY","NO_PROXY","SSL_CERT_FILE"]{
        if let Some(v)=std::env::var_os(key){cmd.env(key,v);}
    }
    cmd.env("CODEX_HOME",home).args(rows(&spec["args"]).iter().map(text));
    let mut c=worker::start(cmd)?;
    c.call("initialize",json!({"clientInfo":{"name":"agent_cli_hub","title":"Agent CLI Hub","version":"1.0.0"},
        "capabilities":{"experimentalApi":true}}))?;
    c.send(json!({"method":"initialized","params":{}}))?;
    let auth=c.call("account/read",json!({"refreshToken":false}))?;
    let a=&auth["account"];
    if a["type"]!="chatgpt"||!text(&a["email"]).eq_ignore_ascii_case(email){
        return Err("선택한 계정과 Codex 로그인 계정이 일치하지 않습니다.")
    }
    Ok(c)
}
