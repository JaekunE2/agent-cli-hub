use super::*;
use std::sync::{LazyLock,Mutex};
use std::time::Duration;

struct Pending{dir:String,at:i64,job:Capture,tag:Option<String>}
static LIVE:LazyLock<Mutex<HashMap<String,Pending>>>=LazyLock::new(Default::default);

pub(crate) async fn start(h:&Hub,b:&V)->Option<(String,i64)>{
    if b["submit"]!=true||b["interactiveReply"]==true||b["nativeSlash"]==true||!b["text"].is_string(){return None}
    let sid=b["expectedSessionId"].as_str()?.to_owned();
    let now=crate::usage::millis() as i64;
    {
        let mut jobs=LIVE.lock().ok()?;
        jobs.retain(|_,v|now-v.at<7200000);
        if jobs.contains_key(&sid)||jobs.len()>=24{return None}
    }
    let (terms,_)=h.host.display(&h.auth.token).await.ok()?;
    let t=target::owner(&terms,&number(&b["id"])?.to_string(),&b["expectedStartedAt"]).ok()?;
    if t["agent"]!="codex"||t["sessionId"]!=sid||t["projectTask"].is_object()||t["remoteRun"].is_object(){return None}
    let dir=target::current(t).1.unwrap_or_else(||text(&t["cwd"]).to_owned());
    let path=dir.clone();
    let job=tokio::time::timeout(Duration::from_millis(1400),
        tokio::task::spawn_blocking(move||begin(&path))).await.ok()?.ok()??;
    let tag=text(&b["_suffix"]).rsplit_once(" [Hub SMART ").and_then(|(_,tail)|tail.split_once(']'))
        .map(|(id,_)|id.to_owned());
    LIVE.lock().ok()?.insert(sid.clone(),Pending{dir,at:now,job,tag});
    Some((sid,now))
}
pub(crate) fn cancel(key:Option<(String,i64)>){
    if let (Some((id,at)),Ok(mut jobs))=(key,LIVE.lock()){
        if jobs.get(&id).is_some_and(|j|j.at==at){jobs.remove(&id);}
    }
}
pub(crate) fn finish(sid:&str,at:i64,tags:&[String],needed:bool)->Option<V>{
    let pending={
        let mut jobs=LIVE.lock().ok()?;
        let age=at.checked_sub(jobs.get(sid)?.at)?;
        if age<0{return None}
        if jobs.get(sid)?.tag.as_ref().is_some_and(|tag|!tags.contains(tag)){
            jobs.remove(sid);
            return None
        }
        jobs.remove(sid)?
    };
    if !needed||crate::usage::millis() as i64-pending.at>7200000{return None}
    let (a,b)=pending.job.finish()?;
    counts(&pending.dir,&a,&b)
}
pub(super) fn counts(dir:&str,a:&V,b:&V)->Option<V>{
    let raw=git(dir,&["diff","--numstat","-z","--relative","--no-renames","--no-ext-diff",
        "--no-textconv","--ignore-submodules=all",text(&a["tree"]),text(&b["tree"]),"--","."]).ok()?;
    let mut items=Vec::new();
    for line in raw.split_terminator('\0'){
        let mut fields=line.splitn(3,'\t');
        let (plus,minus,path)=(fields.next()?,fields.next()?,fields.next()?);
        if !valid_file(path)||!stats::allowed(path)||path.chars().any(char::is_control){continue}
        let mut file=json!({"path":path,"hasDiff":false});
        if let (Ok(n),Ok(m))=(plus.parse::<u64>(),minus.parse::<u64>()){
            file["added"]=n.into();file["removed"]=m.into();
        }
        items.push(file);
        if items.len()>20{break}
    }
    (!items.is_empty()).then_some(V::Array(items))
}
