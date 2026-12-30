use super::*;
pub(super) fn count(rows:&[String],end:usize,want:&str)->u16{
    let start=rows[..end].iter().rposition(|r|{
        let line=r.trim().trim_start_matches(['•','·']).trim().to_ascii_lowercase();
        ["queued follow-up inputs","messages to be submitted at end of turn","messages to be submitted after next tool call"]
            .iter().any(|v|line.starts_with(v))
    });
    let mut messages=Vec::<String>::new();
    if let Some(i)=start{
        for line in rows[i+1..end].iter().map(|l|l.trim()).filter(|l|!l.is_empty()){
            if let Some(v)=line.strip_prefix(['•','·','↳']){
                messages.push(v.trim_start().into())
            }else if let Some(last)=messages.last_mut(){
                last.push(' ');last.push_str(line)
            }else{messages.push(line.into())}
        }
    }
    for row in rows{
        if let Some((label,text))=row.trim().split_once(':'){
            if label.eq_ignore_ascii_case("queued"){messages.push(text.trim().into())}
        }
    }
    messages.iter().filter(|m|normalize(body(m))==want).count() as u16
}

