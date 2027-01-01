use super::V;
type Error=(&'static str,&'static str);
const BAD:Error=("INVALID_INPUT","Invalid schedule request fields");
fn fields(v:&V,keys:&str)->bool{
    v.as_object().is_some_and(|o|o.keys().all(|k|keys.split_whitespace().any(|s|s==k)))
}
pub fn uuid(id:&str)->bool{
    id.len()==36&&id.bytes().enumerate().all(|(i,b)|
        if matches!(i,8|13|18|23){b==b'-'}else{b.is_ascii_hexdigit()})
}
pub fn check(op:&str,v:&V)->Result<(),Error>{
    let keys=match op{
        "preview"=>"trigger",
        "create"=>"activate name trigger target prompt overlap misfire timeoutSec verification",
        "update"=>"revision name trigger target prompt overlap misfire timeoutSec verification replaceUnsupported",
        "confirmEnded"=>"revision runId",
        "pause"|"resume"|"archive"=>"revision",
        "hold"=>"revision held holdUntil",
        "runNow"=>"revision requestId retryRunId",
        _=>return Err(BAD)
    };
    if !fields(v,keys){return Err(BAD)}
    if v.get("replaceUnsupported").is_some_and(|x|!x.is_boolean()){return Err(BAD)}
    if v.get("activate").is_some_and(|x|!x.is_boolean()){
        return Err(("INVALID_INPUT","Activate must be true or false"))
    }
    if op=="hold"{
        if !v["held"].is_boolean(){
            return Err(("INVALID_INPUT","held must be true or false"))
        }
        if let Some(u)=v.get("holdUntil").filter(|x|!x.is_null()){
            if !u.as_str().is_some_and(|s|chrono::DateTime::parse_from_rfc3339(s).is_ok()){
                return Err(("INVALID_INPUT","holdUntil must be an RFC3339 timestamp"))
            }
        }
    }
    if keys.starts_with("revision")&&!matches!(v["revision"].as_u64(),Some(1..=9007199254740991)){
        return Err(("INVALID_REVISION","A positive revision is required"))
    }
    let valid=|k:&str|v[k].as_str().is_some_and(uuid);
    if op=="confirmEnded"&&!valid("runId"){return Err(("INVALID_INPUT","Invalid run ID"))}
    if op=="runNow"&&!valid("requestId"){return Err(("INVALID_REQUEST_ID","A UUID request ID is required"))}
    if v.get("retryRunId").is_some()&&!valid("retryRunId"){return Err(("INVALID_INPUT","Invalid retry run ID"))}
    if let Some(t)=v.get("trigger"){
        let allowed=match t["kind"].as_str(){
            Some("interval")=>"kind everyMinutes",Some("event")=>"kind event target",
            _=>"kind expression timeZone"
        };
        if !fields(t,allowed){return Err(BAD)}
    }else if op=="preview"{return Err(BAD)}
    if v.get("target").is_some_and(|t|!fields(t,"projectId version taskId cwd sessionId termId sessionLabel cli accountId fallbackAccountId referenceDirs model effort appId actionId"))||
        (!v["verification"].is_null()&&!fields(&v["verification"],"path behavior")){return Err(BAD)}
    Ok(())
}
pub fn proxy(key:&str)->bool{
    matches!(key,"forwarded"|"x-forwarded-for"|"x-forwarded-host"|"x-forwarded-proto"|"x-real-ip"|
        "x-hub-relay-internal"|"tailscale-user-login")
}

#[cfg(test)]
mod tests{
    use super::check;
    use serde_json::json;

    #[test]
    fn hold_input_validation(){
        assert!(check("hold",&json!({"revision":1,"held":true,"holdUntil":"2026-12-31T00:00:00Z"})).is_ok());
        assert!(check("hold",&json!({"revision":1,"held":true,"holdUntil":null})).is_ok());
        assert!(check("hold",&json!({"revision":1,"held":false})).is_ok());
        assert!(check("hold",&json!({"revision":1,"held":"yes"})).is_err());
        assert!(check("hold",&json!({"revision":1,"held":true,"holdUntil":"not-a-date"})).is_err());
        assert!(check("hold",&json!({"revision":1,"held":true,"extra":1})).is_err());
        assert!(check("hold",&json!({"revision":0,"held":true})).is_err());
    }
}
