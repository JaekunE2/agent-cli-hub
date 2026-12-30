use super::*;
use std::os::windows::process::CommandExt;
use windows_sys::Win32::System::Threading::CREATE_NEW_CONSOLE;
mod command;
pub(crate) async fn open(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !local(&headers){return forbidden()}
    match run(&h,b).await{
        Ok(v)=>(StatusCode::OK,Json(v)),
        Err(e)=>e
    }
}
async fn run(h:&Hub,mut b:V)->ResultV{
    let ide=command::validate(&mut b)?;
    let sid=text(&b["resume"]);
    let claim=if sid.is_empty(){None}else{Some(crate::sessions::erase::claim(sid).ok_or_else(changed)?)};
    if !sid.is_empty()&&!ide{
        let (rows,_)=h.host.display(&h.auth.token).await.map_err(|_|uncertain())?;
        if rows.iter().any(|r|r["sessionId"]==sid&&r["exited"].is_null()){
            return Err(error("ALREADY_RUNNING","이미 열린 세션입니다. 기존 터미널을 사용하세요."))
        }
    }
    let port=h.port;
    let stop=h.stopping.clone();
    spawn_blocking(move||{
        let spec=prepare::spec(&b,&V::Null,None,port)?;
        if spec["meta"]["workspaceFolders"].is_object(){
            return Err(error("FOLDERS_UNSUPPORTED","여러 폴더를 연결한 세션은 허브에서 여세요."))
        }
        let sid=text(&spec["meta"]["sessionId"]);
        let guard=if !sid.is_empty()&&claim.is_none(){
            Some(crate::sessions::erase::claim(sid).ok_or_else(changed)?)
        }else{claim};
        if !sid.is_empty()&&!crate::history::policy::read().is_some_and(|p|!p.hidden.contains(sid)){return Err(changed())}
        let mut cmd=command::build(&spec,ide)?;
        if !ide{cmd.creation_flags(CREATE_NEW_CONSOLE);}
        if stop.load(std::sync::atomic::Ordering::SeqCst){return Err(changed())}
        let mut child=cmd.spawn().map_err(|_|error("EXTERNAL_START_FAILED","외부 창을 열 수 없습니다. 설치 경로를 확인하세요."))?;
        if !ide&&guard.is_some(){
            tokio::spawn(async move{
                let _guard=guard;
                while let Ok(None)=child.try_wait(){tokio::time::sleep(std::time::Duration::from_secs(2)).await}
            });
        }
        Ok(json!({"ok":true,"external":true,"ide":ide}))
    }).await.map_err(|_|uncertain())?
}
