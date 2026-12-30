use super::*;
pub(crate) mod project;
use crate::Hub;
use std::sync::LazyLock;
type Reply=(StatusCode,Json<Value>);
fn deny()->Reply{(StatusCode::FORBIDDEN,Json(json!({"error":"허브 PC에서만 사용할 수 있습니다."})))}

pub(crate) fn redact(v:&mut Value,token:&str)->bool{
    static PRIVATE:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r#"(?im)(?:\b[a-z]:[\\/]|\\\\[^\s]|file://|/(?:home|users|mnt|private|var|tmp|etc|opt)/|(?:password|passphrase|비밀번호|인증\s*코드|token|api[_ -]?key|secret|암호|cookie)\s*["']?\s*[:=]|\bbearer\s+|\b(?:gh[pousr]_|github_pat_|glpat-|sk-|AKIA)[\w-]{8,}|https?://[^\s/]+@)[^\r\n]*"#).unwrap());
    match v{
        Value::String(s)=>{
            let clean=PRIVATE.replace_all(&clean(s,token),"[비공개]").into_owned();
            if *s!=clean{*s=clean;return true}
            s.contains("[REDACTED")
        }
        Value::Object(m)=>{
            let mut masked=false;
            m.retain(|k,_|!matches!(k.as_str(),"root"|"cwd"|"parent"|"env"|"base"|"path"|"original"));
            for value in m.values_mut(){masked|=redact(value,token)}
            if masked{m.remove("revision");}
            masked
        }
        Value::Array(a)=>a.iter_mut().fold(false,|changed,p|redact(p,token)||changed),
        _=>false
    }
}
pub(crate) async fn remote(h:Hub,op:&str,mut b:Value)->Reply{
    let token=h.auth.clone();
    if ["cwd","root","parent","path","upload","env"].iter().any(|k|b.get(*k).is_some())||
        redact(&mut b,&token.token){return deny()}
    let (code,Json(mut result))=match op{
        "/api/transcript/sidechat"=>sidechat::wiki(h,b).await,
        "/api/shared-library" if matches!(text(&b["action"]),"list"|"save"|"history"|"activity"|"compile"|"jobs")=>
            handler::json(h,b,false).await,
        _=>return deny(),
    };
    if result.is_object()&&result["binding"].is_string(){
        result["wikiImport"]=json!(false);
        result["originals"]=json!(false);
    }
    redact(&mut result,&token.token);
    (code,Json(result))
}
