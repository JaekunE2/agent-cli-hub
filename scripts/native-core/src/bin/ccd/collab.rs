use super::*;
mod query;
mod write;
mod messages;
mod wait;
mod format;
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let project=a.need("project")?;
    let base=format!("/api/projects/{}/collab",part(project)?);
    let sub=match a.pos(1){""=>"status",s=>s};
    if matches!(sub,"wait"|"listen"){
        let (q,watch)=if sub=="wait"{(a.pos(2),a.get("id"))}else{("","")};
        if sub=="wait"&&q.is_empty()&&watch.is_empty(){return Err("질문 번호 또는 --id 구독 번호가 필요합니다.".into())}
        return wait::run(c,a,&base,a.need("session")?,q,watch).await
    }
    let r=if let Some(suffix)=query::path(a,sub){
        c.get(&format!("{base}{suffix}")).await?
    }else{
        let (path,mut body)=write::request(a,sub)?;
        if matches!(sub,"claim"|"release"){
            let id=if a.pos(2).is_empty(){a.get("task")}else{a.pos(2)};
            let snapshot=c.get(&base).await?;
            let board=&snapshot["taskBoard"];
            if board.is_object(){
                body["expectedRevision"]=board["tasks"][id]["revision"].clone();
                body["projectRevision"]=board["projectRevision"].clone();
                numbers(a,&mut body,&[("rev","expectedRevision")])?;
            }
        }
        c.post(&format!("{base}/{path}"),body).await?
    };
    if matches!(sub,"ask"|"delegate"|"review-request"){
        let m=&r["message"];
        let id=m["id"].as_str().filter(|v|!v.is_empty()).ok_or("발신 질문 번호가 없습니다.")?;
        if a.has("auto-answer")&&sub!="delegate"&&m["status"]=="delivered"&&r["deduplicated"]!=true{
            let result=c.post(&format!("{base}/dialogue"),json!({"questionId":id})).await?;
            output(a,&result,result["reply"]["body"].as_str().unwrap_or("추가 호출이 중지됐습니다."));
            return Ok(())
        }
        if a.has("wait"){return wait::run(c,a,&base,a.need("from")?,id,"").await}
    }
    if a.has("json")||matches!(sub,"meet"|"answer"|"end-meeting"){print(&r)}
    else{format::render(sub,project,&r)}
    Ok(())
}
fn part(s:&str)->Result<String>{
    if matches!(s,""|"."|"..")||s.contains(['/','\\'])||s.chars().any(char::is_control){return Err("항목 ID를 확인하세요.".into())}
    Ok(encode(s))
}
fn numbers(a:&Args,v:&mut V,fields:&[(&str,&str)])->Result<()>{
    for (k,name) in fields{if a.has(k){v[*name]=json!(a.number(k)?)}}
    Ok(())
}
