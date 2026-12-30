use super::*;
mod binding;
mod compose;
mod deliver;
mod group;
pub(crate) mod cooperate;

pub(super) struct Plan{binding:V,question:String,group:Option<String>}

pub(super) async fn begin(h:&Hub,b:&V)->Result<Option<Plan>>{
    if b["reviewWithMain"]!=true{return Ok(None)}
    if !history::valid(text(&b["callId"]),"dc-"){return Err(bad("검토 호출 ID를 확인하세요."))}
    let binding=binding::current(h,b).await?;
    let question=crate::redaction::clean(text(&b["question"]).trim(),&h.auth.token);
    let group=if text(&b["compareId"]).is_empty(){
        if b.get("reviewCount").is_some_and(|v|v!=1){return Err(bad("검토 개수를 확인하세요."))}
        None
    }else{
        let count=num(&b["reviewCount"]);
        if !history::valid(text(&b["compareId"]),"cmp-") || !matches!(count,2|3){
            return Err(bad("두 개 또는 세 개의 비교 결과만 함께 검토할 수 있습니다."))
        }
        Some(group::register(h,&binding,&question,text(&b["compareId"]),count)?)
    };
    Ok(Some(Plan{binding,question,group}))
}
fn success(r:&V)->bool{
    r["ok"]==true && r["status"]=="done" && r["cancelled"]!=true && r["historyError"].is_null() &&
        !matches!(text(&r["reply"]).trim(),""|"(응답 없음)")
}
impl Plan{
    pub(super) async fn complete(self,h:Hub,result:Option<V>){
        let row=result.filter(success);
        if let Some(key)=self.group{
            if let Some(r)=&row{let _=deliver::mark(&h,r,"collecting").await;}
            group::settle(h,key,Some(row)).await
        }else if let Some(row)=row{
            deliver::finish(h,self.binding,self.question,vec![row]).await
        }
    }
}
