use super::*;
// Only the original Codex PTY may receive a single extra Enter. Revalidate the
// exact visible draft and then ensure no output changed while checking its owner.
pub(crate) fn pending(host:&Host,id:&str,generation:u64,request:&(String,u64),meta:&Arc<V>){
    let same=|t:&Term|t.generation==generation&&t.agent()=="codex"&&t.process.is_some()
        &&t.hibernate.as_ref()==Some(request)&&t.meta["sessionId"]==request.0
        &&Arc::ptr_eq(&t.meta,meta)&&t.viewers.receiver_count()==0
        &&t.probe.is_none()&&t.meta["needsInput"]!=true&&t.meta["status"]=="idle";
    let Ok((t,visible))=crate::read::with_screen(host,id,0,|t|{
        if !same(t)||t.revision<=request.1{return Err("changed")}
        Ok(snapshot(host,t))
    },|cache,t,u|{
        let visible=cache.parser.as_ref().is_some_and(|p|p.screen().size()==(u.rows,u.cols)&&
            screen::matches_prompt(p.screen(),"codex",true));
        (t,visible)
    })else{return};
    if !visible||children::alone(&t,true).is_err(){return}
    let Ok(mut s)=host.state.lock()else{return};
    if s.stopping{return}
    let Some(current)=s.terms.get_mut(id)else{return};
    if same(current)&&t==snapshot(host,current)&&current.write("\r"){current.revision+=1}
}

#[test]
fn exact_draft_only(){
    for (s,allowed) in [("› /exit",true),("› /exit now",false),("› ",false),("› /exit\r\nmore\x1b[1;8H",false)]{
        let mut p=vt100::Parser::default();
        p.process(s.as_bytes());
        assert_eq!(screen::matches_prompt(p.screen(),"codex",true),allowed);
    }
}
