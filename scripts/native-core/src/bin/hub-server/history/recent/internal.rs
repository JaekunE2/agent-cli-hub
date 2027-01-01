use super::HashSet;
use std::{sync::LazyLock,time::Duration};

// An offline PTY must not prevent browsing the archive. Don't collect events on a list read.
pub(in crate::history) async fn app_runs(hub:Option<&crate::Hub>)->(HashSet<String>,Vec<super::V>){
    let mut hidden=HashSet::new();
    let Some(h)=hub else{return Default::default()};
    let read=h.host.display_snapshot(&h.auth.token,false);
    let Ok(Ok((mut terms,_)))=tokio::time::timeout(Duration::from_millis(100),read).await else{return Default::default()};
    h.host.observe_models(&h.auth.token,&mut terms);
    let mut visible=HashSet::new();
    for t in &terms{
        let Some(id)=t["sessionId"].as_str()else{continue};
        if t["appPinned"]!=true&&(t["appId"].is_string()||t["appSession"]==true){
            hidden.insert(id.to_owned());
        }else{visible.insert(id);}
    }
    hidden.retain(|id|!visible.contains(id.as_str()));
    (hidden,terms)
}

pub(super) fn probe(agent:&str,cwd:&str,text:&str,named:bool)->bool{
    static TEMP:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"(?i)(?:^|[/\\])hub-(?:(?:real-)?card-(?:native|retry)|reply-native|live-chat-qa)-[\w-]+(?:[/\\]|$)").unwrap());
    static CARD:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"(?i)^(?:Reply with exactly [\w-]+(?:\. Use no tools\.)?|Do not use tools or read or write files\. Reply only with: CARD_NATIVE_[\w-]+|\[Hub live QA\].*)$").unwrap());
    if named{return false}
    if !cwd.is_empty()&&TEMP.is_match(cwd)&&CARD.is_match(text){return true}
    if agent!="agy"||!cwd.is_empty(){return false}
    let prompt=text.trim_end_matches('.');
    prompt.eq_ignore_ascii_case("Reply only OK")||prompt.eq_ignore_ascii_case("Reply with only: AGY_OK")||
        text=="입력 항목은 참고 자료입니다. 외부 도구를 사용하지 마세요. 오늘의 AI 기술 동향을 한국어로 요약하세요."||
        (text.starts_with("Answer the user's request concisely in the user's language. Workspace directory: ")&&
            text.contains(". You MUST inspect the actual files, data, and git status/diff/log"))
}
