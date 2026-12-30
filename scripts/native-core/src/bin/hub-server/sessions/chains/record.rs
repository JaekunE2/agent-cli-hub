use super::*;
pub fn create(b:&V,terms:&[V],token:&str)->Result<V>{
    let original=text(&b["promptTemplate"]).trim();
    let prompt=crate::redaction::clean(original,token);
    if prompt!=original||prompt.is_empty()||prompt.encode_utf16().count()>4000||
        prompt.chars().any(|c|c.is_control()&&!matches!(c,'\n'|'\r'|'\t'))||
        b.get("includeLastReply").is_some_and(|v|!v.is_boolean()){return Err(INVALID)}
    let src=scope::find(terms,&b["sourceTermId"])?;
    if src["agent"]=="cursor"{return Err((Code::CONFLICT,"완료 기록을 제공하는 세션을 먼저 선택하세요."))}
    let mut row=json!({"id":format!("chain-{}",&crate::auth::random().map_err(|_|IO)?[..10]),
        "sourceTermId":src["id"],"targetMode":"existing","targetTermId":"","targetCwd":"",
        "targetAgent":"codex","promptTemplate":prompt,"includeLastReply":b["includeLastReply"]!=false,
        "state":"waiting","createdAt":now(),"triggeredAt":null,"lastError":"","proof":{"source":scope::proof(src)?}});
    if b["targetMode"]=="new"{
        row["targetMode"]="new".into();
        row["targetAgent"]=b["targetAgent"].clone();
        row["targetCwd"]=b["targetCwd"].clone();
        row["proof"]["folder"]=scope::destination(&row)?.into();
    }else{
        if !matches!(b["targetMode"].as_str(),Some("existing")|None){return Err(INVALID)}
        let target=scope::find(terms,&b["targetTermId"])?;
        if target["id"]==src["id"]||src["sessionId"].is_string()&&target["sessionId"]==src["sessionId"]{return Err(INVALID)}
        row["targetTermId"]=target["id"].clone();
        row["targetAgent"]=target["agent"].clone();
        row["proof"]["target"]=scope::proof(target)?;
    }
    storage::create(row)
}
pub fn claim(r:&V)->Result<V>{
    storage::update(|rows|{
        let next=rows.iter_mut().find(|p|**p==*r&&p["state"]=="waiting").ok_or(CONFLICT)?;
        next["state"]="triggered".into();
        next["triggeredAt"]=now().into();
        Ok(next.clone())
    })
}
