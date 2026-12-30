use super::*;

fn eligible(v:&V)->bool{
    if v["requester"]!="hub-cleanup"||v["status"]!="pending"||!v["input"].is_null()||
        !matches!(text(&v["type"]),"cleanup-confirm"|"cleanup-purge"|"nas-archive")||text(&v["seal"]).is_empty(){return false}
    let Ok(ts)=chrono::DateTime::parse_from_rfc3339(text(&v["createdAt"]))else{return false};
    let age=chrono::Utc::now().timestamp_millis().saturating_sub(ts.timestamp_millis());
    age>=0&&age<v["ttlMs"].as_i64().unwrap_or(600000).min(259200000)
}
fn marker(v:&V)->String{
    let mut original=v.clone();
    let Some(map)=original.as_object_mut()else{return String::new()};
    for k in ["messageId","sentAt"]{map.remove(k);}
    digest(original.to_string().as_bytes())[..32].to_owned()
}
impl Bridge<'_>{
    pub(super) async fn request(&self,id:i64,path:&Path)->Result<()>{
        let Ok((Some(raw),mut v))=read(path)else{return Ok(())};
        if !eligible(&v)||!v["sentAt"].is_null(){return Ok(())}
        let key=marker(&v);
        let msg=format!("{} · {}\n{}\n허브 보고서를 확인한 뒤 선택하세요.",
            text(&v["title"]),text(&v["report"]),text(&v["detail"]));
        let label=if v["type"]=="cleanup-purge"{"영구 삭제 승인"}else{"승인"};
        let keys=json!({"inline_keyboard":[[{"text":label,"callback_data":format!("yes:{key}")},
            {"text":"거절","callback_data":format!("no:{key}")}]]});
        let reply=self.message(id,&msg,keys).await?;
        v["messageId"]=json!(user(&reply["message_id"]).ok_or(FAIL)?);
        v["sentAt"]=json!(now());
        persist(path,&raw,&v)
    }
    pub(in crate::plugins::telegram) fn decision(&self,id:i64,cb:&V)->Result<()>{
        if !self.cfg.approvals||self.state.owner(&self.cfg.users)!=Some(id){return Err(BAD.into())}
        let (op,key)=text(&cb["data"]).split_once(':').ok_or(BAD)?;
        let status=match op{"yes"=>"approved","no"=>"denied",_=>return Err(BAD.into())};
        let msg=user(&cb["message"]["message_id"]).ok_or(BAD)?;
        for path in files(&self.root,"approvals")?{
            let Ok((Some(raw),mut v))=read(&path)else{continue};
            if !eligible(&v)||v["messageId"]!=msg||marker(&v)!=key{continue}
            v["status"]=json!(status);
            v["decidedAt"]=json!(now());
            v["decidedBy"]=json!(id.to_string());
            return persist(&path,&raw,&v)
        }
        Err(BAD.into())
    }
}
#[cfg(test)]
mod tests;
