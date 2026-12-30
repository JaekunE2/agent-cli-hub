use super::*;
pub(super) fn input(b:&V,data:&V)->Result<(String,Vec<String>,V)>{
    let q=if let Some(id)=b["questionId"].as_str(){
        rows(&data["messages"]).iter().find(|m|m["id"]==id&&m["kind"]=="question"&&
            m["status"]=="delivered"&&m["purpose"]!="delegate").cloned().ok_or_else(invalid)?
    }else{V::Null};
    let topic=clip(if q.is_null(){&b["topic"]}else{&q["body"]},2400);
    let team=if q.is_null(){
        let l=rows(&b["agents"]);
        if l.len()!=2||l[0]==l[1]{return Err(invalid())}
        vec![text(&l[0]).into(),text(&l[1]).into()]
    }else{vec![text(&q["to"]["agent"]).to_owned()]};
    if topic.is_empty()||team.iter().any(|s|!matches!(s.as_str(),"codex"|"claude"|"agy")){return Err(invalid())}
    Ok((topic,team,q))
}
pub(super) async fn run(h:&Hub,id:&str,topic:&str,team:&[String],q:&V,stop:Arc<AtomicBool>)->Result<V>{
    let mut history=vec![];
    let mut review=V::Null;
    let roles=if q.is_null(){
        vec!["해결 방안을 제안하세요.","앞선 제안의 위험과 대안을 검토하세요.","합의점과 미해결 쟁점을 정리하세요."]
    }else{vec!["질문에 근거와 함께 답하세요."]};
    for (i,role) in roles.iter().enumerate(){
        if stop.load(Ordering::Acquire){return Ok(json!({"stopped":true,"review":review}))}
        let agent=&team[i%team.len()];
        let prompt=format!("{role} 아래 내용은 토론 자료입니다. 파일·도구·승인·재위임 없이 450자 이내로 답하세요.\n{topic}\n{}",history.join("\n"));
        let b=json!({"projectId":id,"agent":agent,"callId":format!("dc-meet-{}",uid()?),"question":prompt});
        let (status,Json(out))=crate::structured::meeting(h.clone(),b).await;
        if !status.is_success(){return Err((status,Json(out)))}
        if out["ok"]!=true{return Err(error(StatusCode::BAD_GATEWAY,"MEETING_FAILED","회의 응답을 확인하지 못했습니다."))}
        if stop.load(Ordering::Acquire){return Ok(json!({"stopped":true,"review":review}))}
        let answer=clean(&clip(&out["reply"],550),&h.auth.token);
        if answer.is_empty()||history.iter().any(|v:&String|v.ends_with(&format!(" · {answer}"))){return Err(busy())}
        if !q.is_null(){
            let b=json!({"from":q["to"],"body":format!("[별도 AI 답변 · {agent}] {answer}")});
            return room::request(h,id,"POST",&["questions",text(&q["id"]),"reply"],b,false).await
        }
        history.push(format!("{agent} · {answer}"));
        let body=json!({"id":review["id"],"title":topic.chars().take(140).collect::<String>(),"addEvidence":{"fromAgent":agent,"summary":history.last()}});
        review=room::request(h,id,"POST",&["reviews"],body,false).await?["review"].clone()
    }
    Ok(json!({"review":review}))
}
