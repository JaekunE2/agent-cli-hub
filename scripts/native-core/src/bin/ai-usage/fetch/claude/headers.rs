use super::*;
pub fn parse(headers:&reqwest::header::HeaderMap,owner:&str,map:&V,en:bool)->Option<V>{
    let h=|k:&str|headers.get(format!("anthropic-ratelimit-unified-{k}")).and_then(|v|v.to_str().ok());
    let mut meters=vec![];
    for (key,name) in ["5h","7d"].iter().zip(meters::labels(en)){
        if let Some(util)=h(&format!("{key}-utilization")).and_then(|x|x.parse::<f64>().ok()){
            let t=h(&format!("{key}-reset")).and_then(|x|x.parse::<i64>().ok())
                .and_then(|n|DateTime::<Utc>::from_timestamp(n,0)).map(|d|d.to_rfc3339_opts(SecondsFormat::Millis,true));
            meters.push(json!({"name":name,"usedPercent":meters::pct(util*100.),"resetsAt":t}))
        }
    }
    if meters.is_empty(){return None}
    let mut notes=vec![];
    if let Some(status)=h("status").filter(|v|*v!="allowed"){
        notes.push(lang(en,&format!("현재 상태: {status} (한도 도달)"),&format!("Status: {status} (limit reached)")))
    }
    if h("overage-status")==Some("allowed"){notes.push(lang(en,"추가 사용량(overage) 사용 가능","Overage available"))}
    notes.push(lang(en,"조회할 때마다 1토큰짜리 요청을 보내므로 5분마다만 갱신합니다","Each check uses one token. Refreshes every 5 minutes."));
    let org=headers.get("anthropic-organization-id").and_then(|v|v.to_str().ok()).unwrap_or("");
    let email=if !owner.is_empty(){owner.into()}else if let Some(v)=map[org].as_str(){v.to_owned()}
        else if org.is_empty(){String::new()}else{
            notes.push(lang(en,"계정 이름을 표시하려면 이 카드에 owner를 지정하세요","Set owner to display the account name"));
            format!("{} {}…",lang(en,"조직","Org"),org.chars().take(8).collect::<String>())
        };
    Some(json!({"plan":lang(en,"OAuth 토큰","OAuth token"),"email":email,"meters":meters,"notes":notes}))
}
