use super::*;
pub(super) async fn list(h:Hub,v:&V)->Result<V,Reply>{
    let q=json!({"term":v["termId"],"expectedStartedAt":v["startedAt"],"expectedSessionId":v["sessionId"]});
    let (s,Json(l))=crate::chat::run(h,"list",q,false).await;
    if s.is_success(){Ok(l)}else{Err((s,Json(l)))}
}
pub(super) fn items(list:&V)->V{
    V::Array(rows(&list["items"]).iter().chain(rows(&list["receipts"])).filter_map(|r|{
        let id=r["replyId"].as_str()?;
        let state=match text(&r["state"]){"confirmed"=>"accepted","queued"=>"queued","skipped"=>"skipped",_=>"uncertain"};
        Some(json!({"requestId":id,"state":state,"at":r["at"],"preview":text(&r["text"]).chars().take(80).collect::<String>()}))
    }).collect())
}
pub(super) async fn change(h:Hub,v:&V,mode:&str,id:&str,input:String)->Reply{
    let mut b=json!({"expectedStartedAt":v["startedAt"],"expectedSessionId":v["sessionId"]});
    if mode=="cancel"{
        let l=match list(h.clone(),v).await{Ok(l)=>l,Err(e)=>return e};
        let Some(row)=rows(&l["items"]).iter().find(|r|r["replyId"]==id&&r["state"]=="queued")else{
            return error(StatusCode::CONFLICT,"대기 중인 답장만 취소할 수 있습니다.")
        };
        b["termId"]=v["termId"].clone();
        b["action"]=json!("skip");
        b["expectedState"]=json!("queued");
        for k in ["id","startedAt","revision"]{b[k]=row[k].clone()}
        return crate::chat::run(h,"change",b,false).await
    }
    b["id"]=v["termId"].clone();
    b["deliveryId"]=json!(format!("card-{id}"));
    b["text"]=json!(input);
    b["submit"]=json!(true);
    b["immediate"]=json!(mode=="now");
    b["afterTurn"]=json!(mode=="after");
    b["queueIfBusy"]=json!(true);
    crate::chat::run(h,"send",b,false).await
}
