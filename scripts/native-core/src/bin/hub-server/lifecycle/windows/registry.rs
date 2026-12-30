use super::*;
use std::sync::{LazyLock,Mutex};
use std::time::{Instant,Duration};
type Key=(usize,u32);
type Entry=(Child,Instant);
static ITEMS:LazyLock<Mutex<HashMap<Key,Entry>>>=LazyLock::new(Default::default);
fn fresh(e:&Entry)->bool{e.1.elapsed()<Duration::from_secs(120)}
fn key(row:&V)->Option<Key>{
    Some((usize::try_from(row["hwnd"].as_u64()?).ok()?,u32::try_from(row["pid"].as_u64()?).ok()?))
}
pub(super) fn remember(rows:&[V],kids:&HashMap<u32,Child>){
    if let Ok(mut entries)=ITEMS.lock(){
        entries.retain(|_,e|fresh(e));
        if entries.len()>500{entries.clear()}
        for row in rows{
            let Some(k)=key(row)else{continue};
            if let Some(item)=kids.get(&k.1){entries.insert(k,(item.clone(),Instant::now()));}
        }
    }
}
pub(super) fn lookup(pid:u32,hwnd:Option<usize>,terms:&[V])->Option<usize>{
    let (handle,item)={
        let entries=ITEMS.lock().ok()?;
        let mut hits=entries.iter().filter(|((w,p),e)|*p==pid&&hwnd.is_none_or(|id|*w==id)&&fresh(e));
        let ((w,_),(item,_))=hits.next()?;
        if hits.next().is_some(){return None}
        (*w,item.clone())
    };
    if !terms.iter().any(|t|t["pid"]==item.root&&t["startedAt"]==item.start&&t["exited"].is_null()&&
        t["operator"]!=true&&t["remoteRun"]!=true&&t["hibernation"]!=true){return None}
    let kids=owned::children(&[(item.root,item.start)]);
    (kids.get(&pid)==Some(&item)).then_some(handle)
}
