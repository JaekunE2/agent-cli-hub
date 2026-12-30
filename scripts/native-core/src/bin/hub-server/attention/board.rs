use super::*;

pub(super) fn notices(data:&V)->Vec<V>{
    let mut out=vec![];
    let unread=|kind:&str|data[kind].as_array().into_iter().flatten()
        .filter(|r|r["unread"]==true&&r["resolved"]!=true&&r["recoveredAt"].as_u64().unwrap_or(0)==0)
        .collect::<Vec<_>>();
    let inbox=unread("inbox");
    if let Some(r)=inbox.iter().max_by_key(|r|r["at"].as_u64().unwrap_or(0)){
        out.push(json!({"kind":"chbook","id":"inbox","event":r["id"],"at":r["at"],
            "title":"CHBook","reason":format!("확인할 활동 {}건",inbox.len())}));
    }
    let issues=unread("issues");
    if let Some(r)=issues.first(){
        let extra=if issues.len()>1{format!(" 외 {}건",issues.len()-1)}else{String::new()};
        let label=r["label"].as_str().unwrap_or("작업");
        let why=r["reason"].as_str().unwrap_or("실패");
        let reason=crate::redaction::clean(&format!("{label} · {why}{extra}"),"");
        out.push(json!({"kind":"hub-issue","id":"local","event":r["id"],"at":r["openedAt"],
            "title":"허브 로컬 오류","reason":reason.chars().take(240).collect::<String>()}));
    }
    out
}
pub(crate) fn select(file:Option<String>){
    let Ok(mut guard)=STORE.lock()else{return};
    let s=guard.get_or_insert_with(Inbox::default);
    if s.board_file!=file{s.board=None;s.board_file=file}
}
pub(super) fn update(s:&mut Inbox){
    if let Some(file)=s.board_file.as_deref(){
        if refresh(file,&mut s.board,notices).is_none(){s.board=None}
    }
}
