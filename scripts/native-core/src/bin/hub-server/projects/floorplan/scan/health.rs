use super::*;
static PRIVATE:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r#"(?i)(?:\bsk-(?:proj-|svcacct-)?[a-z0-9_-]{24,}|\bAKIA[A-Z0-9]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:password|api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]\s*['"][^'"]{10,})"#).unwrap());
pub(in super::super) fn sensitive(line:&str)->bool{PRIVATE.is_match(line)}
pub(super) fn add(list:&mut Vec<V>,path:&str,line:usize,level:&str,title:&str,msg:&str){
    if list.len()>=30{return}
    list.push(json!({"id":format!("{level}:{path}:{line}"),"file":path,"line":line,
        "severity":level,"title":title,"detail":format!("{path} · {line}행 · {msg}"),"fixPrompt":format!("{path} · {line}행에서 {msg}")}))
}
pub(super) fn check(list:&mut Vec<V>,v:&mut V,body:&str,token:&str){
    if matches!(s(&v["layer"]),"test"|"docs")||v["ext"]==".json"{return}
    let path=s(&v["id"]);
    let mut issue=false;
    for (n,line) in body.lines().enumerate(){
        if sensitive(line)||!token.is_empty()&&line.contains(token){
            issue=true;
            add(list,path,n+1,"critical","민감 정보 패턴 확인","인증 정보를 코드와 분리하고 노출 여부를 확인하세요.");
            break
        }
    }
    if let Some(ep)=rows(&v["endpoints"]).first().filter(|v|v["hasAuth"]==false){
        issue=true;
        add(list,path,ep["line"].as_u64().unwrap_or(1) as usize,"warn","인증 처리 위치 확인",
            "파일 내에 인증 확인 표시가 없습니다. 공통 미들웨어 적용 여부를 확인하세요.")
    }
    if v["lines"].as_u64().unwrap_or(0)>900{
        issue=true;
        add(list,path,1,"info","대형 파일","역할별로 분리할 수 있는지 검토하세요.")
    }
    v["hasIssue"]=json!(issue)
}
