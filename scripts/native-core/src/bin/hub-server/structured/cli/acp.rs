use super::*;
use app_server::pipe;
use std::time::Instant;
mod session;
const BROKEN:Fail=(Code::BAD_GATEWAY,"ACP 응답이 중단됐습니다. 이미 보낸 요청은 재전송하지 않습니다.");
const STOP:Fail=(Code::CONFLICT,"요청을 중단했습니다.");

struct Client{
    pipe:pipe::Pipe,
    stop:watch::Receiver<bool>,
    shutdown:watch::Receiver<bool>,
    id:String,
}

pub async fn attempt(h:&Hub,job:Arc<runtime::Job>,doc:&V,token:&str)->Result<bool>{
    // Explicit model and effort choices stay on the plan-only launcher.
    if doc["account"]!="local" || !text(&doc["model"]).is_empty() || !text(&doc["effort"]).is_empty(){return Ok(false)}
    let agent=text(&doc["agent"]).to_owned();
    let body=invoke::prompt(doc,token,false)?;
    let token=token.to_owned();
    let port=h.port;
    let shutdown=h.stop.subscribe();
    static SLOTS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let permit=SLOTS.try_acquire().map_err(|_|CONFLICT)?;
    spawn_blocking(move||{
        let stop=job.cancel();
        if *stop.borrow() || *shutdown.borrow(){return Err(STOP)}
        let Some(pipe)=pipe::connect(port,&agent,"default",permit) else{return Ok(false)};
        let mut client=Client{pipe,stop,shutdown,id:String::new()};
        let ready=client.open();
        if client.stopped(){return Err(STOP)}
        match ready{
            Ok(true)=>{},
            Ok(false)=>return Ok(false),
            Err(e) if e==BROKEN=>return Ok(false),
            Err(e)=>return Err(e),
        }
        client.prompt(&job,&body,&token)?;
        Ok(true)
    }).await.map_err(|_|IO)?
}

impl Client{
    fn stopped(&self)->bool{*self.stop.borrow() || *self.shutdown.borrow()}
    fn request(&mut self,id:u8,method:&str,params:V)->Result<V>{
        self.pipe.request(id,method,params,Instant::now()+Duration::from_secs(6),&self.stop,&self.shutdown,BROKEN)
    }
    fn open(&mut self)->Result<bool>{
        let init=self.request(1,"initialize",json!({"protocolVersion":1,"clientCapabilities":{}}))?;
        if init["protocolVersion"]!=1 || !matches!(&init["agentCapabilities"]["sessionCapabilities"]["close"],V::Object(_)|V::Bool(true)){
            return Ok(false)
        }
        let s=self.request(2,"session/new",json!({"cwd":self.pipe.cwd,"mcpServers":[]}))?;
        self.id=text(&s["sessionId"]).to_owned();
        if self.id.is_empty()||self.id.len()>512||self.id.chars().any(char::is_control){return Ok(false)}
        self.plan(&s["modes"])
    }
}
