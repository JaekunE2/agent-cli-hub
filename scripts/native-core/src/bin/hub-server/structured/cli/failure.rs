use super::*;

// Return only a fixed diagnosis. CLI messages may contain prompts or credentials.
pub(super) fn classify(v:&V,fallback:Fail)->Fail{
    let mut s=String::new();
    for key in ["message","codexErrorInfo","codex_error_info","subtype","code","result"]{
        s.extend(text(&v[key]).chars().take(1024));
        s.push(' ');
    }
    if let Some(code)=v["code"].as_i64(){s.push_str(&code.to_string())}
    let (code,message)=crate::structured::cli_failure(&s);
    if code=="CLI_FAILED"{fallback}else{(fallback.0,message)}
}

const AUTH:(&str,&str)=("CLI_AUTH","선택한 CLI 계정의 로그인 상태를 확인하세요.");
const LIMIT:(&str,&str)=("CLI_RATE_LIMIT","모델 요청이 많습니다. 잠시 후 다시 보내세요.");
const QUOTA:(&str,&str)=("CLI_QUOTA_EXHAUSTED","사용량 한도에 도달했습니다. 한도가 갱신된 뒤 다시 보내세요. 자동 재전송하지 않습니다.");
const MODEL:(&str,&str)=("CLI_MODEL_UNAVAILABLE","선택한 모델을 사용할 수 없습니다. 모델과 계정을 확인하세요.");
const CONNECTION:(&str,&str)=("CLI_CONNECTION","모델 서버에 연결하지 못했습니다. 네트워크와 서버 상태를 확인하세요.");
pub(crate) fn cli_failure(line:&str)->(&'static str,&'static str){
    let s=line.chars().take(8192).collect::<String>().to_ascii_lowercase();
    let has=|parts:&[&str]|parts.iter().any(|p|s.contains(p));
    let status=|code:&str|s.split(|c:char|!c.is_ascii_alphanumeric()).any(|n|n==code);
    if status("401")||has(&["not logged in","not authenticated","unauthenticated","please sign in","please log in","unauthorized","login required","authentication","invalid api key","expired token"]){
        AUTH
    }else if has(&["quota","insufficient credits","usage limit","usagelimitexceeded","usage_limit_exceeded"]){
        QUOTA
    }else if status("429")||has(&["rate limit","rate_limit","ratelimit","too many requests","resource_exhausted"]){
        LIMIT
    }else if has(&["invalid model","unsupported model"])||has(&["model"])&&has(&["not found","not recognized","not supported"]){
        MODEL
    }else if ["502","503","504"].iter().any(|code|status(code))||
        has(&["econnrefused","econnreset","etimedout","fetch failed","connection failed","connection closed","connection reset"]){
        CONNECTION
    }else{("CLI_FAILED","CLI가 요청을 완료하지 못했습니다.")}
}

pub fn code(message:&str)->&'static str{
    [AUTH,LIMIT,QUOTA,MODEL,CONNECTION].into_iter().find(|row|row.1==message).map_or("CLI_FAILED",|r|r.0)
}
#[cfg(test)]mod tests;
