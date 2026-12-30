use super::*;
use crate::structured::notice;
mod prepare;
mod handoff;

pub(super) mod live;

pub async fn request(h:Hub,req:Request)->Result<(Code,V)> {
    if !req.headers().get("content-type").is_some_and(|s|s.as_bytes().starts_with(b"application/json")) {
        return Err((Code::METHOD_NOT_ALLOWED,"JSON 요청을 확인하세요."))
    }
    let bytes=axum::body::to_bytes(req.into_body(),1024*1024).await.map_err(|_|IO)?;
    let b:V=serde_json::from_slice(&bytes).map_err(|_|bad("Gemini 요청을 확인하세요."))?;
    let create=matches!(text(&b["action"]),"create"|"start");
    let stream=b["action"]!="dot-send";
    let guard=if create { None } else {
        if stream && b["action"]!="send" && b["action"]!="handoff"{return Err(bad("현재 로컬 Gemini 대화에서 직접 전송만 지원합니다."))}
        let id=text(&b["id"]).to_owned();
        if !valid(&id){return Err(MISSING)}
        Some(live::Guard::reserve(id)?)
    };
    if b["action"]=="handoff" {
        return tokio::spawn(handoff::run(h,b,guard)).await.map_err(|_|IO)?
    }
    let direct=matches!(text(&b["action"]),"send"|"start")&&notice::ordinary(&b,&json!({"role":"user"}));
    let (db,mut doc,request)=spawn_blocking(move||prepare::input(b,create)).await.map_err(|_|IO)??;
    let notify=direct&&request.is_some()&&rows(&doc["contents"]).last().is_some_and(|m|notice::ordinary(&doc,m));
    if let Some((key,wire))=request {
        let id=text(&doc["id"]);
        let result=match transport::generate(key,text(&doc["model"]),wire,stream,id).await{
            Ok(v)=>v,
            Err(e)=>{
                if notify&&!create{notice::send("gemini",id,"gemini","failed",&h.auth.token)}
                return Err(e)
            }
        };
        doc["contents"].as_array_mut().ok_or(IO)?.push(result);
    }
    doc["updatedAt"]=json!(crate::usage::millis());
    let saved=spawn_blocking(move||prepare::save(db,doc,create)).await.map_err(|_|IO)??;
    drop(guard);
    if notify{notice::send("gemini",text(&saved["id"]),"gemini","done",&h.auth.token)}
    crate::events::publish(&h.bus,"recent",&json!({}));
    Ok((if create {Code::CREATED}else{Code::OK},saved))
}
