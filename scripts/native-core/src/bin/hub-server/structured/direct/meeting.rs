use super::*;

pub(crate) async fn meeting(h:Hub,b:V)->Reply {
    let token=h.auth.token.clone();
    let task=spawn_blocking(move||{
        if !history::valid(text(&b["callId"]),"dc-meet-"){return Err(bad("협의 요청 ID를 확인하세요."))}
        request::check(&b)?;
        let query=crate::dashboard::home::delegation::meeting(&b).map_err(|status|(status,match status{
            Code::PRECONDITION_REQUIRED=>"AI 간 호출에 사용자 승인이 필요합니다.",
            Code::TOO_MANY_REQUESTS=>"AI 간 호출 사용 한도에 도달했습니다.",
            _=>"설정에서 참여 AI의 AI 간 호출을 허용하세요.",
        }))?;
        request::prepare(query,&token,None,true)
    }).await;
    let call=match task.unwrap_or(Err(IO)){Ok(c)=>c,Err(e)=>return reply(Err(e))};
    jobs::run(h,&call).await;
    reply(call.view().map(|row|json!({"ok":row["ok"],"reply":row["reply"],"error":row["error"]})))
}
