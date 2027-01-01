use super::*;
const BUSY: Fail = (Code::CONFLICT,"이미 작업 중입니다.");

pub fn apply(doc: &mut V,b: &V,busy: bool) -> Result<bool> {
    let action = text(&b["action"]);
    if action == "queue-remove" {
        let id = text(&b["queueId"]);
        if id.is_empty() {return Err(bad("대기 메시지를 선택하세요."))}
        if let Some(queue)=doc["queue"].as_array_mut(){
            let before=queue.len();
            queue.retain(|v|v["id"]!=id);
            if queue.len()<before{delivery::settle(doc,&b["queueId"],"cancelled")}
        }
        return Ok(false)
    }
    if matches!(action,"answer"|"dismiss-questions"){return questions::apply(doc,b,busy)}
    if !doc["pendingProjectReply"].is_null() || !rows(&doc["pendingQuestions"]).is_empty() {
        return Err((Code::CONFLICT,"앞선 입력을 먼저 확인하세요."))
    }
    match action {
        "configure" => {
            if busy || !rows(&doc["queue"]).is_empty() {return Err(BUSY)}
            delivery::revision(doc,b)?;
            config::configure(doc,b)?;
            Ok(false)
        }
        "queue-resume" => if busy {Err(BUSY)} else {delivery::dequeue(doc)},
        "send"|"dot-send"|"queue" => {
            let queue = action == "queue";
            if !queue && busy {return Err(BUSY)}
            if !queue { delivery::revision(doc,b)? }
            if !busy && queue && matches!(text(&doc["status"]),"working"|"waiting"|"stopping") {
                return Err((Code::CONFLICT,"이전 실행 상태를 확인한 뒤 대기 메시지를 보내세요."))
            }
            let item = delivery::prepare(doc,b)?;
            delivery::remember(doc,b,&item);
            if queue && (busy || !rows(&doc["queue"]).is_empty()) {
                if rows(&doc["queue"]).len() >= 10 {return Err(bad("대기 메시지는 최대 10개입니다."))}
                if doc["queue"].is_null() {doc["queue"] = json!([])}
                doc["queue"].as_array_mut().ok_or(IO)?.push(item);
                return Ok(false)
            }
            delivery::start(doc,item)?;
            Ok(true)
        }
        _ => Err(bad("지원하지 않는 대화 작업입니다.")),
    }
}
