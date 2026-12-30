use super::*;
fn cause(run:&V)->&'static str{
    if !yes(&run["targetSnapshot"]["appId"])||run["reason"]!="APP_FAILED"{return "예약 실행 실패"}
    match run["errorSummary"].as_str().unwrap_or_default(){
        "요청 또는 사용량 한도에 도달했습니다. 앱에 지정한 계정의 잔여량과 초기화 시각을 확인하세요."=>"사용량 한도 도달",
        "인증에 실패했습니다. 앱에 지정한 계정의 로그인 상태를 확인하세요."=>"앱 계정 로그인 필요",
        "접근이 거부됐습니다. 계정과 작업 폴더의 권한을 확인하세요."=>"접근 권한 확인",
        "연결에 실패했거나 응답이 늦습니다. 네트워크와 대상 서버 상태를 확인하세요."=>"서버 연결 확인",
        "실행에 필요한 파일이나 프로그램을 찾지 못했습니다. 앱 설정과 설치 상태를 확인하세요."=>"실행 파일 확인",
        "포트가 이미 사용 중입니다. 앱의 포트 설정을 확인하세요."=>"포트 사용 중",
        _=>"예약 실행 실패"
    }
}
pub fn notices(data:&V)->Vec<V>{
    let active:std::collections::HashMap<_,_>=rows(&data["schedules"]).iter()
        .filter(|s|s["state"]=="active").filter_map(|s|Some((s["id"].as_str()?,s))).collect();
    let mut runs:Vec<_>=rows(&data["runs"]).iter().collect();
    runs.sort_by_key(|r|r["createdAt"].as_str());
    let mut streaks:Vec<(&str,&V,&V,usize)>=vec![];
    for r in runs{
        let Some(id)=r["scheduleId"].as_str()else{continue};
        if !active.get(id).is_some_and(|s|s["revision"]==r["scheduleRevision"]){continue}
        if r["status"]=="succeeded"{streaks.retain(|v|v.0!=id);continue}
        if !matches!(r["status"].as_str(),Some("failed"|"timeout"|"timed_out"|"interrupted")){continue}
        let reason=if yes(&r["reason"]){&r["reason"]}else{&r["status"]};
        if let Some(last)=streaks.iter_mut().find(|v|v.0==id){
            if last.2==reason&&last.1.get("errorSummary")==r.get("errorSummary"){last.3+=1}
            else{*last=(id,r,reason,1)}
        }else{streaks.push((id,r,reason,1))}
    }
    streaks.into_iter().map(|(id,r,_,n)|{
        let mut message=cause(r).to_owned();
        if n>1{message.push_str(&format!(" · {n}회 연속"))}
        json!({"kind":"schedules","id":id,"title":active[id]["name"],"event":r["id"],"reason":message})
    }).collect()
}
