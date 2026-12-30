use super::*;
pub(super) fn request(a:&Args,sub:&str)->Result<(String,V)>{
    let id=||part(a.pos(2));
    let mut b=json!({});
    if a.has("from"){b["from"]=json!({"sessionId":a.get("from")})}
    let route=match sub{
        "meet"=>{
            b=json!({"agents":a.need("agent")?.split(',').map(str::trim).collect::<Vec<_>>(),"topic":a.need("body")?});
            "dialogue"
        }
        "answer"=>{id()?;b=json!({"questionId":a.pos(2)});"dialogue"}
        "end-meeting"=>{b=json!({"stop":true});"dialogue"}
        "ask"|"delegate"|"review-request"=>{
            let purpose=match sub{"delegate"=>"delegate","review-request"=>"review",_=>"question"};
            b=json!({"from":{"sessionId":a.need("from")?},"to":{"sessionId":a.need("to")?},"body":a.need("body")?,
                "purpose":purpose,"expectedRecipientSessionId":a.get("expected-session"),
                "taskId":a.get("task"),"threadId":a.get("thread"),"subject":a.get("subject"),"idempotencyKey":a.get("key")});
            numbers(a,&mut b,&[("timeout","waitTimeoutMs"),("max-rounds","maxRounds")])?;
            "questions"
        }
        "reply"|"ack"=>{
            if sub=="reply"{
                b["body"]=json!(a.get("body"));b["accept"]=json!(a.has("accept"));b["resolution"]=json!(a.or("resolution","answered"));
            }else{b=json!({"sessionId":a.get("session")})}
            return Ok((format!("questions/{}/{sub}",id()?),b))
        }
        "stop"=>return Ok((format!("threads/{}/stop",id()?),json!({"reason":a.or("reason","사용자가 CLI에서 자동 왕복을 중단했습니다.")}))),
        "notice"=>{
            b["title"]=json!(a.get("title"));b["body"]=json!(a.need("body")?);b["severity"]=json!(a.or("severity","info"));
            b["requiresReply"]=json!(a.has("require-reply"));
            "notices"
        }
        _=>return Err("지원하지 않는 협업 명령입니다.".into())
    };
    Ok((route.into(),b))
}
