use super::*;
use sha2::{Digest,Sha256};

fn issue()->Option<String>{
    let mut bytes=[0u8;16];
    getrandom::fill(&mut bytes).ok()?;
    Some(bytes.iter().map(|b|format!("{b:02x}")).collect())
}
// Only parse dirty screens, never hold the PTY state lock while interpreting terminal output.
pub(crate) fn refresh(h:&Host,target:Option<&str>){
    let work={
        let Ok(s)=h.state.lock()else{return};
        let snapshot=|t:&Term|(t.prompt.dirty&&eligible(t)).then(||(t.id.clone(),t.generation,t.revision));
        match target{
            Some(id)=>s.terms.get(id).and_then(snapshot).into_iter().collect::<Vec<_>>(),
            None=>s.terms.values().filter_map(snapshot).collect(),
        }
    };
    for (id,generation,revision) in work{
        let result=read::with_screen(h,&id,0,|t|{
            if t.generation!=generation||t.revision!=revision||!t.prompt.dirty{return Err("changed")}
            Ok((t.meta["sessionId"].clone(),t.meta["agent"].clone()))
        },|c,(session,agent),u|{
            let rows=&c.lines[c.lines.len().saturating_sub(u.rows.get() as usize)..];
            let (kind,once,block)=startup::assess(rows);
            let stamp=if once{Sha256::digest(rows.join("\n").as_bytes()).to_vec()}else{vec![]};
            let signal=if agent=="agy"{agy::signal(rows)}else{agy::Signal::Quiet};
            let codex=if agent=="codex"{codex::signal(rows)}else{codex::Signal::Unknown};
            let settings=timeline::settings(rows,agent.as_str().unwrap_or_default());
            (kind,once,stamp,session,signal,codex,block,settings,timeline::selected(rows,kind),stall::reason(rows))
        });
        let Ok((kind,once,stamp,session,signal,codex,block,settings,selection,reason))=result else{continue};
        let Ok(mut s)=h.state.lock()else{return};
        let Some(t)=s.terms.get_mut(&id)else{continue};
        if t.generation!=generation||t.revision!=revision||!t.prompt.dirty||t.meta["sessionId"]!=session{continue}
        let p=&mut t.prompt;
        if p.stamp!=stamp||p.session!=session{
            p.used=false;
            p.quick=if once{issue().map(quick::Ticket::new)}else{None};
        }
        p.monitor.update(&session,&settings,selection,t.started);
        p.signal=reason;
        p.agy=signal;
        p.codex=codex;
        p.session=session;
        p.revision=revision;
        p.kind=kind;
        p.block=block;
        p.stamp=stamp;
        p.dirty=false;
    }
}
