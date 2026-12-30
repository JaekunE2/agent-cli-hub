use super::*;
pub const CAUSES:[(&str,&str,&str);6]=[
    ("quota","요청 또는 사용량 한도에 도달했습니다. 앱에 지정한 계정의 잔여량과 초기화 시각을 확인하세요.","사용량 한도 도달"),
    ("auth","인증에 실패했습니다. 앱에 지정한 계정의 로그인 상태를 확인하세요.","앱 계정 로그인 필요"),
    ("access","접근이 거부됐습니다. 계정과 작업 폴더의 권한을 확인하세요.","접근 권한 확인"),
    ("network","연결에 실패했거나 응답이 늦습니다. 네트워크와 대상 서버 상태를 확인하세요.","서버 연결 확인"),
    ("runtime","실행에 필요한 파일이나 프로그램을 찾지 못했습니다. 앱 설정과 설치 상태를 확인하세요.","실행 파일 확인"),
    ("port","포트가 이미 사용 중입니다. 앱의 포트 설정을 확인하세요.","포트 사용 중"),
];
pub fn public(v:&V)->Option<&'static str>{
    if v["reason"]=="HELD"{return Some("일시 보류 중")}
    if v["reason"]!="APP_FAILED"||text(&v["targetSnapshot"]["appId"]).is_empty(){return None}
    CAUSES.iter().find(|(_,msg,_)|*msg==v["errorSummary"]).map(|x|x.2)
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn held_hint_is_exposed(){
        assert_eq!(public(&json!({"reason":"HELD"})),Some("일시 보류 중"));
    }
}
