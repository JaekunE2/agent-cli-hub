use super::*;
use std::{fs::File,sync::atomic::AtomicBool};
mod input;
mod frame;
const CLOSED:Fail=(Code::CONFLICT,"Sandbox 화면 연결이 종료됐습니다. Windows 창과 연결 상태를 확인하세요.");
static ACTIVE:Mutex<Option<Link>>=Mutex::new(None);
const IDLE:Duration=Duration::from_secs(12);
struct Link{
    token:String,
    seq:u32,
    input:File,
    frame:File,
    closed:Arc<AtomicBool>,
    image:Vec<u8>,
    last:Instant,
}
fn open()->Result<Link>{
    let id=manager::active(&native::Windows)?;
    let dir=tempfile::Builder::new().prefix("hub-desktop-").tempdir().map_err(|_|IO)?;
    let file=|name:&str|File::options().create_new(true).read(true).write(true).open(dir.path().join(name)).map_err(|_|IO);
    let (input,frame)=(file("input")?,file("frame")?);
    let token=crate::auth::random().map_err(|_|IO)?;
    let closed=native::start(&id,dir)?;
    Ok(Link{token,seq:0,input,frame,closed,image:vec![],last:Instant::now()})
}

async fn expire(token:String){
    loop{
        tokio::time::sleep(IDLE).await;
        let Ok(mut lock)=ACTIVE.try_lock() else{continue};
        let Some(c)=lock.as_ref().filter(|v|v.token==token) else{return};
        if c.last.elapsed()>=IDLE{*lock=None;return}
    }
}

fn act(b:V)->Result<Response>{
    let mut lock=ACTIVE.try_lock().map_err(|_|BUSY)?;
    let action=text(&b["action"]);
    if action=="open"{
        if lock.is_some(){return Err(BUSY)}
        let mut link=open()?;
        let out=link.next(vec![],true,false)?;
        tokio::spawn(expire(link.token.clone()));
        *lock=Some(link);
        return Ok(out)
    }
    let Some(c)=lock.as_mut().filter(|s|s.token==text(&b["token"]))else{
        if action=="close"{return Ok(Json(json!({})).into_response())}
        return Err(CLOSED)
    };
    if action=="close"{*lock=None;return Ok(Json(json!({})).into_response())}
    if action!="frame"{return Err(INVALID)}
    let result=c.next(input::events(&b["events"])?,false,b["binary"]==true);
    if result.is_err(){*lock=None}
    result
}

pub async fn handle(headers:HeaderMap,Json(b):Json<V>)->Response{
    if let Err(e)=local(&headers){return response(Err(e))}
    response(spawn_blocking(move||act(b)).await.unwrap_or(Err(IO)))
}
