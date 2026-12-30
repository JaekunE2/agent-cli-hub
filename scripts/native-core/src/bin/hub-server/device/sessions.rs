use super::*;
use std::time::{Instant,Duration};

struct Screen{id:String,size:Option<(u32,u32)>}
struct Entry{remote:bool,expires:Instant,view:Arc<Mutex<Screen>>}
static LIVE:LazyLock<Mutex<HashMap<String,Entry>>>=LazyLock::new(Default::default);
const TTL:Duration=Duration::from_secs(30);
const EXPIRED:&str="기기 연결이 만료됐습니다. 다시 연결하세요.";

fn open(b:&V,remote:bool)->Result<Reply>{
    let id=b["id"].as_str().ok_or(INVALID)?;
    adb::authorized(id)?;
    let key=crate::auth::random().map_err(|_|LIMIT)?;
    let mut list=LIVE.lock().map_err(|_|LIMIT)?;
    let now=Instant::now();
    list.retain(|_,e|e.expires>now);
    if list.len()>=12{return Err("열어 둔 테스트 기기 창을 닫은 뒤 다시 연결하세요.")}
    let view=Arc::new(Mutex::new(Screen{id:id.into(),size:None}));
    list.insert(key.clone(),Entry{remote,expires:now+TTL,view});
    Ok(Reply::Data(json!({"token":key})))
}
pub(super) fn apply(b:&V,remote:bool)->Result<Reply>{
    let action=b["action"].as_str().ok_or(INVALID)?;
    match action{
        "list"=>return Ok(Reply::Data(json!({"devices":adb::list()?}))),
        "open"=>return open(b,remote),
        _=>()
    }
    let key=b["token"].as_str().ok_or(EXPIRED)?;
    let mut list=LIVE.lock().map_err(|_|LIMIT)?;
    let now=Instant::now();
    list.retain(|_,e|e.expires>now);
    if action=="close"{
        let ok=list.get(key).is_some_and(|e|e.remote==remote);
        if ok{list.remove(key);}
        return Ok(Reply::Data(json!({"ok":ok})))
    }
    let entry=list.get_mut(key).filter(|e|e.remote==remote).ok_or(EXPIRED)?;
    let view=entry.view.clone();
    let mut screen=view.try_lock().map_err(|_|LIMIT)?;
    entry.expires=now+TTL;
    drop(list);
    let id=screen.id.as_str();
    match action{
        "frame"=>{
            let png=adb::run(&["-s",id,"exec-out","screencap","-p"])?;
            screen.size=Some(input::dimensions(&png)?);
            Ok(Reply::Png(png))
        }
        "input"=>{
            let args=input::command(b,screen.size)?;
            let mut cmd=vec!["-s",id,"shell"];
            cmd.extend(args.iter().map(String::as_str));
            adb::run(&cmd)?;
            Ok(Reply::Data(json!({"ok":true})))
        }
        _=>Err(INVALID)
    }
}
