use super::*;
pub(super) fn key(s:&str)->Result<String>{
    if matches!(s,""|"any"){return Ok("any".into())}
    if s.starts_with('-'){return Err(INVALID)}
    if s=="auto"{return Ok(s.into())}
    if let Ok(n)=s.parse::<u32>(){
        if s!=n.to_string(){return Err(INVALID)}
        return Ok(format!("local:{n}"))
    }
    let (host,index)=s.split_once(':').unwrap_or((s,"*"));
    if host!="local"&&!registry::id(host)||index!="*"&&!index.parse::<u32>().is_ok_and(|n|n.to_string()==index){return Err(INVALID)}
    Ok(format!("{host}:{index}"))
}
pub(super) fn spec(b:&V)->Result<V>{
    let gpu=key(text(&b["gpu"]))?;
    if b.get("gpu").is_some_and(|v|!v.is_string())||b.get("exclusive").is_some_and(|v|!v.is_boolean()&&v!="1"){return Err(INVALID)}
    let exclusive=b["exclusive"]==true||b["exclusive"]=="1";
    let mem=if exclusive{0}else{parse::memory(&b["mem"])?};
    if !exclusive&&mem==0&&b["heartbeat"]==true{return Err(INVALID)}
    let ram=parse::memory(&b["ram"])?;
    let est=b.get("estMin").or_else(||b.get("est")).filter(|v|!v.is_null()&&v!=&"")
        .map(parse::duration).transpose()?;
    Ok(json!({"gpu":gpu,"exclusive":exclusive,"memMB":mem,"ramMB":(ram>0).then_some(ram),
        "estMin":est,"passwordSsh":b["passwordSsh"]==true}))
}
pub(super) fn add(state:&mut V,b:&V,mut t:V,now:u64)->Result<String>{
    let seq=state["seq"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?;
    let tag=crate::auth::random().map_err(|_|IO)?;
    let id=format!("g{seq}-{}",&tag[..12]);
    state["seq"]=seq.into();
    let mut fields=json!({"id":id,"status":"waiting","createdAt":now,"heartbeatAt":now,
        "heartbeat":b["heartbeat"]==true,"holderPid":b["holderPid"].as_u64().filter(|p|(1..=u32::MAX as u64).contains(p)),
        "termId":b["termId"].as_str(),"label":text(&b["label"]).chars().filter(|c|!c.is_control()).take(80).collect::<String>()});
    t.as_object_mut().ok_or(INVALID)?.append(fields.as_object_mut().ok_or(INVALID)?);
    if b.get("grantKey").is_some(){t["nativeGrant"]=execute::proof(b)?.into()}
    state["tickets"].as_array_mut().ok_or(IO)?.push(t);
    Ok(id)
}
