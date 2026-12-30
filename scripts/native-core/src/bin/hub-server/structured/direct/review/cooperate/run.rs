use super::*;

pub(super) async fn start(h:Hub,b:V,q:String,agents:Vec<String>,cfg:V){
    let Ok(batch)=uuid()else{return};
    let mut tasks=vec![];
    let cmp=if agents.len()>1{format!("cmp-coop-{batch}")}else{String::new()};
    for (i,agent) in agents.iter().enumerate(){
        let role=if i==0{"설계 위험과 개선 방안"}else{"누락된 테스트와 예외 상황"};
        let question=crate::redaction::clean(&format!("독립 검토 · {role}을 짧게 보고하세요. 실행이나 수정은 금지합니다.\n{q}"),&h.auth.token);
        let id=format!("dc-coop-{batch}-{agent}");
        let input=json!({"sessionId":b["sessionId"],"termId":b["termId"],
            "expectedStartedAt":b["expectedStartedAt"],"callId":id,"agent":agent,"question":question});
        let prepared=async{
            if binding::current(&h,&b).await?!=b{return Err(CONFLICT)}
            let mut v=crate::dashboard::home::delegation::cooperate(&h,&input,&cfg).await
                .map_err(|code|(code,"검토 권한 또는 호출 한도를 확인하세요."))?;
            if binding::current(&h,&b).await?!=b{return Err(CONFLICT)}
            v["compareId"]=json!(cmp);
            let token=h.auth.token.clone();
            spawn_blocking(move||request::prepare(v,&token,None,true)).await.map_err(|_|IO)?
        }.await;
        match prepared{
            Ok(call)=>{
                history::publish(&h,&b);
                let hub=h.clone();
                tasks.push(tokio::spawn(async move{
                    jobs::run(hub,&call).await;
                    call.view().ok().filter(success)
                }));
            }
            Err((_,msg))=>{
                let mut row=input;
                row["id"]=json!(id);
                row["status"]=json!("error");
                row["ts"]=json!(now());
                row["cooperation"]=json!(true);
                row["error"]=json!(msg);
                row["compareId"]=json!(cmp);
                let _=record_review(&h,row).await;
            }
        }
    }
    let mut done=vec![];
    for task in tasks{if let Ok(Some(row))=task.await{done.push(row)}}
    deliver::finish(h,b,q,done).await
}
