use super::*;
mod rpc;
pub struct Pipe {
    pub cwd:PathBuf,
    acp:bool,
    input:ChildStdin,
    rx:mpsc::Receiver<V>,
}

pub fn open(port:u16,account:&str,permit:tokio::sync::SemaphorePermit<'static>)->Option<Pipe> {
    connect(port,"codex",account,permit)
}

pub fn connect(port:u16,agent:&str,account:&str,permit:tokio::sync::SemaphorePermit<'static>)->Option<Pipe>{
    let acp=matches!(agent,"agy"|"cursor");
    let (mut cmd,cwd)=worker::command(port,agent,account,json!([if acp{"acp"}else{"app-server"}]))?;
    let path=cwd.path().to_owned();
    let mut child=cmd.stdin(Stdio::piped()).spawn().ok()?;
    let input=child.stdin.take()?;
    let rx=worker::events(child,cwd,permit)?;
    Some(Pipe{cwd:path,acp,input,rx})
}

impl Pipe {
    pub fn send(&mut self,mut v:V)->Result<()> {
        if self.acp{v["jsonrpc"]=json!("2.0")}
        writeln!(self.input,"{v}").and_then(|_|self.input.flush()).map_err(|_|BROKEN)
    }
    pub fn next(&mut self)->Result<Option<V>> {self.read(false)}
    pub fn read(&mut self,turn:bool)->Result<Option<V>> {
        match self.rx.recv_timeout(Duration::from_millis(100)){
            Ok(v) if turn && v["method"]=="item/tool/requestUserInput" && !v["id"].is_null()=>Ok(Some(v)),
            Ok(v) if !v["method"].is_null() && !v["id"].is_null()=>{
                let mut response=json!({"id":v["id"]});
                if self.acp && v["method"]=="session/request_permission" {
                    response["result"]=json!({"outcome":{"outcome":"cancelled"}});
                }else if !self.acp && matches!(text(&v["method"]),"item/commandExecution/requestApproval"|"item/fileChange/requestApproval"){
                    response["result"]=json!({"decision":"cancel"});
                }else{response["error"]=json!({"code":-32601,"message":"Unsupported client request"})}
                self.send(response)?;
                Ok(None)
            }
            Ok(v)=>Ok(Some(v)),
            Err(mpsc::RecvTimeoutError::Timeout)=>Ok(None),
            Err(_)=>Err(BROKEN),
        }
    }
}
