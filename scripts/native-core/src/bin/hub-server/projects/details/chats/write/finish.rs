use super::*;
pub(super) fn complete(l:&mut V,t:&str,r:&Run,result:std::result::Result<String,(StatusCode,&'static str)>)->Checked<(String,Option<Run>)>{
    let target=list(l,t)?.iter_mut().find(|c|c["id"]==r.chat).ok_or_else(conflict)?;
    let mut c=body::pack::full(target.clone()).ok_or_else(failed)?;
    let rows=c["messages"].as_array_mut().ok_or_else(failed)?;
    let last=rows.last_mut().filter(|m|m["turn"]["id"]==r.id&&pending(&m["turn"])).ok_or_else(conflict)?;
    let ts=stamp();
    let state=if result.is_ok(){"completed"}else{"failed"};
    last["turn"]["state"]=json!(state);
    last["turn"]["finishedAt"]=json!(ts);
    rows.push(match result{
        Ok(s)=>json!({"role":"assistant","text":s,"ts":ts}),
        Err((_,s))=>json!({"role":"assistant","text":s,"error":s,"ts":ts}),
    });
    c["updatedAt"]=json!(now());
    *target=body::pack::save(c).ok_or_else(failed)?;
    l["subChatReceipts"][t][&r.id]=json!({"chatId":r.chat,"state":state,"at":now()});
    Ok((r.chat.clone(),None))
}
