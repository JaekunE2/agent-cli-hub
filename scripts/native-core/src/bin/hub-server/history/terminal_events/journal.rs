use super::*;
use crate::sessions::disk::File;
type Slot=(String,u64,String);
static SEEN:LazyLock<Mutex<HashMap<Slot,u64>>>=LazyLock::new(Default::default);
pub(crate) fn collect(rows:&mut [V]){
    let mut pending=vec![];
    for t in rows{
        let Some(items)=t.as_object_mut().and_then(|o|o.remove("_terminalEvents"))else{continue};
        let id=text(&t["sessionId"]);
        let Some(stamp)=t["startedAt"].as_u64()else{continue};
        let Some(records)=items.as_array().filter(|v|!v.is_empty()&&v.len()<=12)else{continue};
        if !files::valid(id){continue}
        let slot=(text(&t["id"]).to_owned(),stamp,id.to_owned());
        if let Ok(mut seen)=SEEN.lock(){
            if seen.len()>1024{seen.clear()}
            let latest=seen.entry(slot.clone()).or_default();
            for e in records{
                let n=e["seq"].as_u64().unwrap_or(0);
                if n<=*latest||e["at"].as_u64().unwrap_or(0)<stamp{continue}
                *latest=n;
                pending.push((slot.clone(),e.clone()));
            }
        }
    }
    if pending.is_empty(){return}
    tokio::task::spawn_blocking(move||{
        if write(&pending).is_none(){
            if let Ok(mut seen)=SEEN.lock(){for (slot,_) in pending{seen.remove(&slot);}}
        }
    });
}
fn write(pending:&[(Slot,V)])->Option<()>{
    static WRITE:Mutex<()>=Mutex::new(());
    let _guard=WRITE.lock().ok()?;
    let f=File::open(NEW).ok()?;
    let mut data=f.read().ok()?.unwrap_or_else(||json!({"events":[]}));
    let items=data["events"].as_array_mut()?;
    let mut ids:HashSet<_>=items.iter().map(|e|text(&e["id"]).to_owned()).collect();
    let before=items.len();
    for ((tid,stamp,sid),event) in pending{
        let id=format!("{tid}-{stamp}-{}",event["seq"]);
        if !ids.insert(id.clone()){continue}
        let mut row=event.clone();
        row["id"]=json!(id);row["sessionId"]=json!(sid);
        items.push(row);
    }
    if items.len()==before{return Some(())}
    items.sort_by_key(|e|e["at"].as_i64());
    let extra=items.len().saturating_sub(2000);
    items.drain(..extra);
    f.save(&data).ok()?;
    policy::invalidate(NEW);
    Some(())
}
