use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
pub(super) fn poll(t:&V,s:&V,offset:u64)->Result<V>{
    let id=text(&t["id"]);
    if !matches!(text(&t["phase"]),"running"|"launching"|"completed"|"failed"|"fetchFailed"){return Err(STALE)}
    let input=json!({"id":id,"pid":t["remoteJob"]["pid"],"offset":offset});
    let mut r=rpc::call(s,rpc::POLL,&input,None)?;
    let data=STANDARD.decode(text(&r["chunk"])).map_err(|_|IO)?;
    if data.len()>24576||r["offset"]!=offset.checked_add(data.len() as u64).ok_or(IO)?{return Err(IO)}
    r["output"]=String::from_utf8_lossy(&data).as_ref().into();
    r.as_object_mut().ok_or(IO)?.remove("chunk");
    if r["more"]==true{r["exitCode"]=V::Null}
    if let Some(code)=r["exitCode"].as_i64(){
        let finished=if t["status"]=="granted"{
            retry::finish(t,s,code)?
        }else{t.clone()};
        r["fetchStatus"]=finished["fetchStatus"].clone();
    }else if t["status"]=="granted"&&now().saturating_sub(num(&t["heartbeatAt"]))>15000{
        update(id,|t|{t["heartbeatAt"]=now().into();Ok(())})?;
    }
    Ok(r)
}
pub(super) fn recover(st:&V){
    for t in rows(&st["tickets"]).iter().filter(|t|t["status"]=="granted"&&t["nativeGrant"].is_string()&&
        matches!(text(&t["phase"]),"launching"|"running")&&now().saturating_sub(num(&t["heartbeatAt"]))>60000).take(4){
        let Ok(server)=target(t)else{continue};
        let input=json!({"id":t["id"],"pid":t["remoteJob"]["pid"],"offset":0});
        let result=rpc::call(&server,rpc::POLL,&input,None);
        if let Some(code)=result.ok().and_then(|v|v["exitCode"].as_i64()){
            let _=retry::finish(t,&server,code);
        }else{
            let _=update(text(&t["id"]),|t|{t["heartbeatAt"]=now().into();Ok(())});
        }
    }
}
