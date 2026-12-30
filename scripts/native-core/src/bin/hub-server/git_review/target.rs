use super::*;
use std::sync::{LazyLock,Mutex};
type Pins=HashMap<String,(u64,Option<String>)>;
static PINS:LazyLock<Mutex<Pins>>=LazyLock::new(||Mutex::new(HashMap::new()));
pub(super) fn key(t:&V)->String{format!("{}@{}",text(&t["id"]),t["startedAt"])}
pub(super) fn current(t:&V)->(u64,Option<String>){
    PINS.lock().ok().and_then(|m|m.get(&key(t)).cloned()).unwrap_or_default()
}
pub(super) fn eligible(t:&V)->bool{
    t["exited"].is_null()&&!text(&t["id"]).is_empty()&&number(&t["startedAt"]).is_some()&&
        !text(&t["cwd"]).is_empty()&&[&t["remoteRun"],&t["meta"]["remoteRun"]].into_iter().all(|v|v.is_null()||v==false)&&
        t["operator"]!=true&&t["meta"]["operator"]!=true
}
pub(super) fn public(t:&V,dir:&str,rev:u64)->String{
    scope::alias("session",&format!("{}:{rev}",key(t)),dir)
}
pub(super) fn owner<'a>(terms:&'a [V],id:&str,stamp:&V)->Result<&'a V>{
    let t=terms.iter().find(|t|eligible(t)&&t["id"]==id).ok_or(STALE)?;
    if !stamp.is_null()&&number(stamp)!=number(&t["startedAt"]){return Err(STALE)}
    Ok(t)
}
pub(super) fn change(t:&V,terms:&[V],q:&V,remote:bool)->Result<()>{
    let _guard=write::lock()?;
    if remote&&q["reset"]!=true{return Err(DENIED)}
    let next=if q["reset"]==true{None}else{Some(root(&directory(text(&q["cwd"]))?)?)};
    let mut m=PINS.lock().map_err(|_|FAILED)?;
    m.retain(|k,_|terms.iter().any(|r|eligible(r)&&key(r)==*k));
    let slot=m.entry(key(t)).or_default();
    if Some(slot.0)!=q["revision"].as_u64(){return Err(STALE)}
    *slot=(slot.0.checked_add(1).ok_or(STALE)?,next);
    Ok(())
}
pub(super) fn view(t:&V,s:&scope::Scope)->V{
    let start=text(&t["cwd"]);
    let mut v=json!({"ok":true,"cwd":s.display,"start":if s.remote{&s.display}else{start},
        "revision":s.rev,"edits":[],"repos":[],"pinned":current(t).1.is_some(),"partial":false});
    if !s.remote{candidates::attach(t,&mut v);}
    v
}
