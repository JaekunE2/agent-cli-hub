use super::*;
pub(super) fn uuid()->Option<String>{
    let mut b=[0u8;16];
    getrandom::fill(&mut b).ok()?;
    b[6]=(b[6]&15)|0x40;
    b[8]=(b[8]&0x3f)|0x80;
    let s=format!("{:032x}",u128::from_be_bytes(b));
    Some(format!("{}-{}-{}-{}-{}",&s[..8],&s[8..12],&s[12..16],&s[16..20],&s[20..]))
}

pub(crate) fn get(t:&Term,query:&V)->Reply{
    if query.get("expectedStartedAt").is_some_and(|v|scalar(v)!=Some(t.started.to_string())){return stale()}
    if query.get("expectedSessionId").is_some_and(|v|v.as_str().is_none_or(str::is_empty)||*v!=t.meta["sessionId"]){
        return fail("SESSION_CHANGED","연결된 대화가 바뀌었습니다.")
    }
    let sid=binding(t);
    let Ok(recent)=RECENT.lock()else{return stale()};
    let rows:Vec<_>=recent.iter().filter(|v|v.generation==t.generation&&v.sid==sid&&v.body["termId"]==t.id)
        .take(12).map(|row|{
            let mut v=row.body.clone();
            v["outputObserved"]=json!(t.output_at>v["at"].as_u64().unwrap_or(u64::MAX));
            v
        }).collect();
    (200,json!({"ok":true,"rows":rows}))
}
