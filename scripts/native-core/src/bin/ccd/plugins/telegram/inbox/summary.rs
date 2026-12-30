use super::*;
pub(super) fn scoped(rows:&[V],allowed:&[String],want:&str)->String{
    let mut out=vec![];
    for t in rows{
        let id=text(&t["id"]);
        let sid=text(&t["sessionId"]);
        if !t["exited"].is_null()||id.is_empty()||!id.bytes().all(|b|b.is_ascii_digit())||
            sid.is_empty()||!allowed.iter().any(|s|s==sid){continue}
        if !want.is_empty()&&want!=format!("t:{id}")&&want!=sid{continue}
        let label=text(&t["sessionName"]).replace(['\r','\n']," ");
        let agent=match text(&t["agent"]){
            "claude"=>"Claude","agy"=>"Antigravity","codex"=>"Codex","cursor"=>"Cursor",_=>"CLI"
        };
        let state=if t["needsInput"]==true{"입력 필요"}else if t["hibernation"]==true{"절전"}
            else if t["status"]=="busy"{"작업 중"}else{"대기"};
        out.push(format!("t:{id} · {agent} · {state} · {}",label.chars().take(40).collect::<String>()))
    }
    if out.is_empty(){"공유된 세션이 없습니다.".into()}else{out.join("\n")}
}
pub(super) async fn render(b:&Bridge<'_>,op:&str,target:&str)->Result<String>{
    Ok(match op{
        "/start"|"/help"=>"허브 읽기 전용\n/status 상태\n/ls 공유 세션\n/read t:번호 세션 상태\n/gpu 대기열\n/accounts 계정 개수".into(),
        "/status"=>{
            b.hub.get("/api/overview").await?;
            "허브가 응답합니다.".into()
        },
        "/read" if target.is_empty()=>"/read t:번호".into(),
        "/ls"|"/read"=>{
            let v=b.hub.get("/api/overview").await?;
            scoped(list(&v["terms"]),&b.cfg.sessions,if op=="/read"{target}else{""})
        },
        "/gpu"=>{
            let v=b.hub.get("/api/gpu").await?;
            format!("GPU {}개 · 실행 중 {}개 · 대기 {}개",list(&v["gpus"]).len(),list(&v["active"]).len(),list(&v["waiting"]).len())
        },
        "/accounts"=>{
            let v=b.hub.get("/api/usage").await?;
            format!("등록 계정 {}개 · 자세한 내용은 허브에서 확인하세요.",list(&v["accounts"]).len())
        },
        _=>"메시지 전송 및 계정 변경은 허브에서 진행하세요. /help".into()
    })
}
