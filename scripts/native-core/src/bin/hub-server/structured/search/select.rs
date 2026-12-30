use super::*;

fn snippet(s:&str,pos:usize)->String{
    let start=pos.saturating_sub(90);
    let mut chars=s.chars().skip(start);
    let raw=chars.by_ref().take(pos.min(90)+190).collect::<String>();
    let mut out=if start>0{"…".to_owned()}else{String::new()};
    out.push_str(&raw.split_whitespace().collect::<Vec<_>>().join(" "));
    if chars.next().is_some(){out.push('…')}
    out
}

pub fn hit(d:&index::Doc,id:&str,p:&policy::Policy,f:&Filter,token:&str)->Option<V>{
    let info=&d.info;
    if info.auto && !f.auto || !f.agent.is_empty() && d.agent!=f.agent ||
        !info.cwd.to_lowercase().contains(&f.cwd) || d.mtime<f.since || d.items.is_empty(){return None}
    let clean=|s:&str|crate::redaction::clean(s,token);
    let title=clean(&p.title(id,info));
    let meta=format!("{title} {}",info.cwd).to_lowercase();
    let exact=f.session.is_empty()&&f.terms.iter().any(|t|t.len()>=6&&id.starts_with(t));
    let mut hits=vec![];
    let mut total=0;
    for row in &d.items{
        if exact && row.i+2<d.count {continue}
        let role=if row.user{"user"}else{"assistant"};
        let ts=if row.ts==0{d.mtime}else{row.ts};
        if matches!(f.role.as_str(),"user"|"assistant") && f.role!=role ||
            ts<f.since || f.until!=0 && ts>f.until {continue}
        let edit=&p.branches["msgEdits"][id][row.i.to_string()]["text"];
        let changed=edit.as_str().map(clean);
        let value=changed.as_deref().unwrap_or(&row.body);
        if f.code && !value.contains("```") {continue}
        let Some(at)=(if exact {Some(0)}else{f.matched(value,&meta)})else{continue};
        total+=1;
        if row.i as i64>f.after && hits.len()<6 {
            hits.push(json!({"i":row.i,"role":role,"ts":ts,"snippet":snippet(value,at)}));
        }
    }
    if total==0{return None}
    Some(json!({"sessionId":id,"agent":d.agent,"cwd":info.cwd,"firstPrompt":clean(&info.first),
        "title":title,"auto":info.auto,"idMatch":exact,"mtime":d.mtime,"hits":hits,
        "total":if exact{d.count}else{total},"partial":d.items.len()<d.count}))
}
