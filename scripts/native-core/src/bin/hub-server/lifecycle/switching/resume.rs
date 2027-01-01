use super::*;
mod restart;

pub(super) async fn apply(h:&Hub,t:&V,mut b:V,explicit:bool)->Result<(V,bool)>{
    let sid=text(&t["sessionId"]);
    b["resume"]=sid.into();
    crate::term::keep_fast(t,&mut b);
    if !t["id"].is_string(){
        let (code,Json(term))=crate::launch::run(h.clone(),b,true,false,false).await;
        if !code.is_success(){return Err((code,Json(term)))}
        let existing=term["existing"]==true;
        return Ok((term,existing))
    }
    let current=super::current(t);
    let alt=text(&b["account"]);
    let same=current==alt||current=="default"&&alt.starts_with("__cli__:");
    let live=t["exited"].is_null();
    let changed=b.as_object_mut().and_then(|m|m.remove("observedChange"))==Some(V::Bool(true));
    if live&&same&&!changed&&["model","effort","serviceTier"].iter().all(|k|b.get(*k).is_none()||text(&t[*k])==text(&b[*k])){
        return Ok((public(t),true))
    }
    if !live&&(t["hibernation"]!=true||t["exited"]!=0){return Err(stale())}
    let _claim=sessions::erase::claim(sid).ok_or_else(stale)?;
    let (row,port)=(t.clone(),h.port);
    let launch=spawn_blocking(move||{
        guard::check(&row,if live{"switch"}else{"wake"},port)?;
        for k in ["title","model","effort"]{
            if !b[k].is_string()&&row[k].is_string(){b[k]=row[k].clone()}
        }
        let spec=wake::prepare(&row,&b,port)?;
        if spec["cwd"]!=row["cwd"]||spec["meta"]["sessionId"]!=row["sessionId"]{return Err(stale())}
        Ok(spec)
    }).await.map_err(|_|offline())??;
    restart::swap(h,t,launch,live,explicit).await.map(|v|(v,false))
}
pub(super) fn public(t:&V)->V{
    let mut out=json!({});
    crate::term::keep_fast(t,&mut out);
    for k in ["id","sessionId","agent","title","startedAt","model","effort","status","account"]{
        if let Some(v)=t.get(k){out[k]=v.clone()}
    }
    out
}
