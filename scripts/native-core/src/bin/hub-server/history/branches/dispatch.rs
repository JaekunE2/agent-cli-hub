use super::*;
use crate::launch::isolation::Ticket;
pub(super) async fn start(h:&Hub,plan:plan::Plan,work:Option<Ticket>,remote:bool)->Result<V>{
    let mut term=match crate::launch::start_pty(h,plan.body).await{
        Ok(t)=>t,
        Err(mut error)=>{
            if error.1.0["delivery"]=="not-sent"{
                if let Some(prev)=plan.saved{
                    if spawn_blocking(move||prev.restore()).await.ok().flatten().is_none(){
                        error=fail("CLI를 열지 못했습니다. 변경된 원본을 덮어쓰지 않고 백업을 보존했습니다.")
                    }
                }
                error=rollback(h,error,work).await;
            }
            return Err(error)
        }
    };
    let mut rec=plan.branch;
    rec["termId"]=term["id"].clone();
    rec["startedAt"]=term["startedAt"].clone();
    let mut result=json!({"ok":true,"mode":rec["mode"],"native":rec["native"],"childSessionId":rec["childSessionId"]});
    if let Some(t)=work{
        rec["worktreeDir"]=json!(t.tree);
        result["isolatedWorktree"]=if remote{json!(true)}else{json!(t.tree)};
    }
    if rec["mode"]!="rewind-edit"{
        let record=rec.clone();
        if spawn_blocking(move||records::add(&record)).await.ok().flatten().is_none(){
            result["linkError"]="분기는 열렸지만 부모 대화 또는 그룹 연결을 저장하지 못했습니다.".into()
        }
        if remote{rec.as_object_mut().unwrap().remove("worktreeDir");}
        result["branch"]=rec;
    }
    if !plan.prompt.is_empty(){
        let mut b=json!({"id":term["id"],"expectedStartedAt":term["startedAt"],"text":plan.prompt,
            "submit":true,"waitForReady":true,"queueIfBusy":true,"deliveryId":uuid()?});
        if term["sessionId"].is_string(){b["expectedSessionId"]=term["sessionId"].clone()}
        let (status,Json(response))=crate::chat::run(h.clone(),"send",b,false).await;
        if !status.is_success()||response["ok"]!=true{
            result["deliveryError"]="분기는 열렸지만 입력 전달을 확인하지 못했습니다. 해당 터미널을 확인하세요.".into()
        }
    }
    if remote{crate::relay::redact(&mut term)}
    result["term"]=term;
    Ok(result)
}
