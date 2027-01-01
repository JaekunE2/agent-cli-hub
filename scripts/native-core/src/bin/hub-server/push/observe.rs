use super::*;
mod change;
mod view;
pub(super) use view::title;
#[derive(Default)]
pub(super) struct Watch{last:u64,prior:HashMap<String,change::Row>}
impl Watch{
    pub(super) fn sample(&mut self,terms:&[V],now:u64)->Vec<V>{
        let mut next=HashMap::new();
        let mut events=Vec::new();
        for t in terms{
            let Some(id)=view::id(t)else{continue};
            let key=format!("{id}:{}",t["startedAt"]);
            let prior=self.prior.remove(&key);
            let (row,fired)=change::update(t,prior,self.last,now);
            if let Some(status)=fired{events.push(view::event(t,id,status))}
            next.insert(key,row);
        }
        self.last=now;
        self.prior=next;
        events
    }
}
pub(super) fn start(h:Hub,s:&'static Service){
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut watch=Watch::default();
        loop{
            if *stop.borrow(){return}
            if s.data.lock().is_ok_and(|v|v.devices.is_empty()){
                watch=Watch::default();
                tokio::select!{_=s.wake.notified()=>continue,_=stop.changed()=>return}
            }
            let mut events=h.bus.subscribe();
            if let Ok((terms,_))=h.host.display(&h.auth.token).await{
                let Ok((terms,_))=tokio::task::spawn_blocking(move||crate::seen::decorate(terms)).await else{continue};
                for event in watch.sample(&terms,crate::usage::millis() as u64){
                    dispatch::notify(s,event,&terms);
                }
            }
            let confirm=watch.prior.values().any(|r|r.pending);
            tokio::select!{
                _=tokio::time::sleep(Duration::from_millis(750))=>{},
                _=stop.changed()=>return
            }
            if !confirm{
                tokio::select!{
                    _=tokio::time::sleep(Duration::from_secs(5))=>{},
                    _=events.recv()=>{},
                    _=s.wake.notified()=>{watch=Watch::default()},
                    _=stop.changed()=>return
                }
            }
        }
    });
}
