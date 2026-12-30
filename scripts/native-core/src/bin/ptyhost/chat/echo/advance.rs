use super::*;
use tokio::time::{timeout,Duration};

// A key can advance only this Hub submission, never a later user edit.
pub(super) fn key(t:&mut Term,keys:&str)->bool{
    let seq=t.prompt.input_seq;
    let stamp=t.write;
    if !input::write(t,keys){return false}
    if let Ok(mut list)=RECENT.lock(){
        if let Some(last)=list.iter_mut().find(|r|r.term==t.id&&r.generation==t.generation&&r.input_seq==seq){
            last.input_seq=t.prompt.input_seq;last.issued=true;
        }
    }
    if t.meta["smartSubmission"]["at"]==stamp&&t.meta["smartSubmission"]["seq"]==seq{
        let s=&mut Arc::make_mut(&mut t.meta)["smartSubmission"];
        s["seq"]=t.prompt.input_seq.into();s["at"]=t.write.into();
    }
    true
}
pub(in crate::chat) fn after(host:&Host,t:&Term,b:&V,edit:bool){
    let text=prompt::body(b);
    if text.is_empty()||text.len()>24000{return}
    let body=Arc::new(json!({"text":text,"submit":true}));
    let (id,sid,gen,seq)=(t.id.clone(),t.meta["sessionId"].clone(),t.generation,t.prompt.input_seq);
    let host=host.clone();
    let mut updates=t.changed.subscribe();
    tokio::spawn(async move{
        let _=timeout(Duration::from_millis(1800),async{
            loop{
                if updates.changed().await.is_err(){return}
                tokio::time::sleep(Duration::from_millis(55)).await;
                let (h,name,check)=(host.clone(),id.clone(),body.clone());
                let Ok(mut s)=tokio::task::spawn_blocking(move||ready::read(&h,&name,&check)).await else{return};
                let Ok(mut st)=host.state.lock()else{return};
                if st.stopping{return}
                let Some(t)=st.terms.get_mut(&id)else{return};
                if t.generation!=gen||t.prompt.input_seq!=seq||t.meta["sessionId"]!=sid||
                    t.exited.is_some()||t.hibernate.is_some()||crate::approval::awaiting_input(t){return}
                s.verify(t);
                if s.blocked||s.search{return}
                let Some(v)=s.frame.as_ref()else{return};
                if edit&&(!s.draft||!v.draft)||!edit&&!v.flush{continue}
                if !edit&&(s.draft||!s.empty_agy()){return}
                if key(t,if edit{"\r"}else{"\x1bm"}){
                    smart::watch(&host,t);
                    host.overview.send_replace(());
                }
                return
            }
        }).await;
    });
}
