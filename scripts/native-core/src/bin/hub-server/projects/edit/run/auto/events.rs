use super::*;
use std::sync::{LazyLock,Mutex as SyncMutex};

// Newer project snapshots replace the waiting work without interrupting an active launch.
struct Pending{revision:u64,batch:String,ready:std::collections::VecDeque<V>}
static PENDING:LazyLock<SyncMutex<HashMap<String,Pending>>>=LazyLock::new(Default::default);
pub(super) struct Driver(Option<String>);

pub(super) fn begin(p:&V,jobs:Vec<V>)->Option<Driver>{
    let id=p["id"].as_str()?;
    let revision=p["revision"].as_u64().unwrap_or_default();
    let batch=crate::schedule::storage::digest(json!(jobs).to_string().as_bytes());
    let mut map=PENDING.lock().ok()?;
    if let Some(g)=map.get_mut(id){
        if g.revision<revision||g.revision==revision&&g.batch!=batch{
            g.batch=batch;
            g.revision=revision;
            g.ready=jobs.into();
        }
        return None
    }
    if jobs.is_empty(){return None}
    map.insert(id.to_owned(),Pending{revision,batch,ready:jobs.into()});
    Some(Driver(Some(id.to_owned())))
}
impl Driver{
    pub(super) fn next(&mut self)->Option<V>{
        let id=self.0.as_ref()?;
        let mut map=PENDING.lock().ok()?;
        let item=map.get_mut(id)?.ready.pop_front();
        if item.is_none(){
            map.remove(id);
            self.0=None;
        }
        item
    }
}
impl Drop for Driver{
    fn drop(&mut self){
        if let Some(id)=self.0.take(){
            if let Ok(mut map)=PENDING.lock(){map.remove(&id);}
        }
    }
}

#[test]
fn project_events_coalesce_release_and_preserve_latest_ready_work(){
    let p=|revision:u64|json!({"id":"event-fixture","revision":revision});
    let mut one=begin(&p(4),vec![json!("first"),json!("old")]).unwrap();
    assert_eq!(one.next(),Some(json!("first")));
    assert!(begin(&p(4),vec![json!("first"),json!("old")]).is_none());
    assert!(begin(&p(4),vec![json!("rollup")]).is_none());
    assert_eq!(one.next(),Some(json!("rollup")));
    assert!(begin(&p(6),vec![json!("ready")]).is_none());
    assert!(begin(&p(5),vec![json!("stale")]).is_none());
    assert_eq!(one.next(),Some(json!("ready")));
    assert_eq!(one.next(),None);
    let mut two=begin(&p(7),vec![json!("post")]).unwrap();
    assert!(begin(&p(8),vec![]).is_none());
    assert_eq!(two.next(),None);
    drop(begin(&p(9),vec![json!("cancel")]).unwrap());
    assert!(begin(&p(10),vec![json!("retry")]).is_some());
}
