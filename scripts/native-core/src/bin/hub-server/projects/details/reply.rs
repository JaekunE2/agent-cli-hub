use super::*;
mod queue;
use crate::projects::edit::run::changes;
pub(super) mod structured;
pub(crate) async fn local(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return error(StatusCode::FORBIDDEN,"허브 연결을 확인하세요.")}
    post(h,b).await
}
pub(super) async fn receipts(h:Hub,mut v:V)->Reply{
    if v["termId"].is_string()&&v["sessionId"].is_string(){
        let list=match queue::list(h,&v).await{Ok(l)=>l,Err(e)=>return e};
        v["receipts"]=queue::items(&list);
    }
    (StatusCode::OK,Json(v))
}
pub(crate) async fn post(h:Hub,b:V)->Reply{
    let mode=text(&b["mode"]);
    let id=text(&b["requestId"]);
    let input=text(&b["text"]).trim().replace("\r\n","\n");
    if !matches!(mode,"now"|"after"|"cancel")||id.len()!=32||
        !id.bytes().all(|c|c.is_ascii_hexdigit()&&!c.is_ascii_uppercase())||
        mode!="cancel"&&(input.is_empty()||input.encode_utf16().count()>12000||input.chars().any(|c|c.is_control()&&!matches!(c,'\n'|'\t'))){
        return error(StatusCode::BAD_REQUEST,"답장과 전달 방식을 확인하세요.")
    }
    let q=Params::from(["projectId","taskId"].map(|k|(k.to_owned(),text(&b[k]).to_owned())));
    let (status,Json(v))=super::read(h.clone(),"task-reply",q,true).await;
    if !status.is_success(){return (status,Json(v))}
    if v["agent"]=="local"&&v["termId"].is_null(){return structured::send(h,v,&b,input).await}
    if !v["termId"].is_string()||!v["sessionId"].is_string()||b["termId"]!=v["termId"]||b["sessionId"]!=v["sessionId"]
        ||mode!="cancel"&&v["canSend"]!=true{
        return error(StatusCode::CONFLICT,"카드의 실행 상태 또는 연결된 대화가 변경됐습니다.")
    }
    let mut out=pick(&v,"termId sessionId taskId projectId");
    out["requestId"]=json!(id);
    let previous=rows(&v["receipts"]).iter().find(|r|r["requestId"]==id).map(|r|text(&r["state"]));
    if mode=="cancel"&&previous==Some("skipped"){
        out["state"]=json!("skipped");
        return (StatusCode::OK,Json(out))
    }
    if previous.is_none()&&mode!="cancel"&&v["trackChanges"]==true{changes::before(&v,id,&input).await}
    let (status,Json(result))=queue::change(h.clone(),&v,mode,id,input).await;
    if result["ok"]!=true||mode=="cancel"||result["queueState"]=="skipped"{changes::cancel(&v,id)}
    if result["ok"]!=true{
        out["error"]=result["error"].clone();
        out["state"]=json!(if result["delivery"]=="unconfirmed"{"uncertain"}else{"not-sent"});
    }else if result["queueState"]=="skipped"{
        out["state"]=json!("skipped");
    }else if result["replayed"]==true&&result["queued"]==true{
        out["state"]=json!(previous.unwrap_or("uncertain"));
    }else{
        out["state"]=json!(if mode=="cancel"{"skipped"}else if result["queued"]==true{"queued"}else{"accepted"});
    }
    if result["ok"]==true&&result["replayed"]!=true&&(out["state"]=="queued"||mode=="cancel"){
        let queued=out["state"]=="queued"||rows(&v["receipts"]).iter().any(|r|r["requestId"]!=id&&r["state"]=="queued");
        let _=tokio::task::spawn_blocking(move||crate::projects::edit::run::reply_event(&h,&v,queued)).await;
    }
    (status,Json(out))
}
