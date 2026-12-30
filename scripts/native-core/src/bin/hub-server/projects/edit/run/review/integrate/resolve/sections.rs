use super::*;
pub(super) struct Section{at:usize,end:usize,id:usize}
pub(super) fn split(name:&str,body:&str,input:&mut Vec<V>)->Option<Vec<Section>>{
    let mut parts=Vec::new();
    let(mut open,mut base,mut divider)=(None,None,None);
    let mut at=0;
    for line in body.split_inclusive('\n'){
        let end=at+line.len();
        let marker=line.trim_end_matches(['\r','\n']).split(' ').next()?;
        match marker{
            "<<<<<<<" if open.is_none()=>open=Some((at,end)),
            "|||||||" if open.is_some()&&base.is_none()&&divider.is_none()=>base=Some((at,end)),
            "=======" if open.is_some()&&divider.is_none()=>divider=Some((at,end)),
            ">>>>>>>"=>{
                let (start,left)=open.take()?;
                let (mid,right)=divider.take()?;
                let id=input.len()+1;
                if id>64{return None}
                let mut row=json!({"id":id,"file":name,"ours":&body[left..base.map_or(mid,|p|p.0)],
                    "theirs":&body[right..at]});
                if let Some((_,b))=base.take(){row["base"]=json!(&body[b..mid])}
                input.push(row);
                parts.push(Section{at:start,end,id});
            }
            "<<<<<<<"|"|||||||"|"======="=>return None,
            _=>{}
        }
        at=end;
    }
    if parts.is_empty()||open.is_some(){return None}
    Some(parts)
}
pub(super) fn apply(body:&str,parts:&[Section],rows:&[V])->Option<String>{
    let mut out=String::with_capacity(body.len());
    let mut at=0;
    for s in parts{
        let value=rows.iter().find(|r|r["id"]==s.id)?["text"].as_str()?;
        let original=&body[s.at..s.end];
        let eol=if original.split_inclusive('\n').next()?.ends_with("\r\n"){"\r\n"}else{"\n"};
        out.push_str(&body[at..s.at]);
        out.push_str(&value.replace("\r\n","\n").replace('\n',eol));
        if original.ends_with('\n')&&!value.ends_with('\n'){out.push_str(eol)}
        at=s.end;
    }
    out.push_str(&body[at..]);
    Some(out)
}
