use super::*;
pub(in crate::chat) struct Gate(Option<Arc<capacity::Run>>);
fn changed()->Reply{fail("PROJECT_CHANGED","프로젝트가 중지되었거나 이 카드의 실행이 변경되었습니다.")}
fn busy()->Reply{fail("PROJECT_CAPACITY","프로젝트에서 진행 중인 다른 작업을 기다리고 있습니다.")}
impl Gate{
    pub(in crate::chat) fn new(meta:&V,id:&str,started:u64,op:&str,b:&V)->Result<Self,Reply>{
        if !meta["projectTask"].is_object()||op=="change"&&b["action"]=="skip"{return Ok(Self(None))}
        let run=lookup(&meta["projectTask"],id,started).ok_or_else(changed)?;
        Ok(Self(Some(run)))
    }
    pub(in crate::chat) fn check(&self,state:&crate::state::State,t:&Term,op:&str,b:&mut V)->Result<bool,Reply>{
        let Some(run)=&self.0 else{return Ok(false)};
        let rows=queue::items(t);
        let queued=match op{
            "change" if b["action"]=="send-now"=>rows.iter().find(|r|r["id"]==b["id"]),
            "drain"=>rows.first(),
            "send" if b["submit"]==true&&!b["keys"].is_array()&&b["nativeSlash"]!=true&&b["interactiveReply"]!=true=>{
                b["_projectScope"]=json!(run.scope);
                None
            }
            _=>return Ok(false)
        };
        if queued.is_some_and(|r|r["_projectScope"].as_str().is_some_and(|s|s!=run.scope)){return Err(changed())}
        let waiting=run.blocked(state,t);
        if waiting&&op=="send"{
            if b["queueIfBusy"]!=true{return Err(busy())}
            b["_projectWait"]=json!(true);
        }
        Ok(waiting)
    }
}
pub(in crate::chat) fn deliver(host:&Host,t:&mut Term,b:&V,op:&str,screen:&ready::Screen,wait:bool)->Reply{
    if op=="drain"{queue::project_wait(t,wait)}
    match op{
        "send" if wait=>queue::push(host,t,b),
        _ if wait=>busy(),
        "send"=>input::send(host,t,b,screen),
        "change"=>queue::change(host,t,b,screen),
        _=>queue::drain(t,screen)
    }
}
