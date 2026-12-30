use super::*;
use regex::Regex;
use std::sync::LazyLock;
static NUMBER:LazyLock<Regex>=LazyLock::new(||Regex::new(r"^-?[0-9]+(\.[0-9]+)?$").unwrap());
static VAR:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\{\{([a-zA-Z0-9_.-]+)\}\}").unwrap());

pub(super) fn http(s:&str)->bool{
    s.get(..7).is_some_and(|p|p.eq_ignore_ascii_case("http://"))||
        s.get(..8).is_some_and(|p|p.eq_ignore_ascii_case("https://"))
}
fn required(s:&str)->bool{
    !VAR.replace_all(s,|m:&regex::Captures|match &m[1]{
        "APP_DIR"|"HUB_DIR"=>"_",_=>""
    }).is_empty()
}
pub(super) fn collect(app:&V,input:&V,draft:bool)->Result<V,Fail>{
    let mut env=json!({});
    for field in rows(&app["settings"]){
        let k=text(&field["key"]);
        let v=input.get(k).unwrap_or_else(||app["env"].get(k).filter(|v|!v.is_null()).unwrap_or(&field["default"]));
        let raw=match v{V::Null=>String::new(),V::String(s)=>s.clone(),_=>v.to_string()};
        let s=raw.trim();
        let error=||bad(&format!("설정 값이 올바르지 않습니다: {}",text(&field["label"])));
        if s.contains(['\r','\n','\0'])||s.encode_utf16().count()>2000{return Err(error())}
        if !s.is_empty(){
            match text(&field["type"]){
                "number" if !NUMBER.is_match(s)=>return Err(error()),
                "url" if !http(s)=>return Err(error()),
                "select" if !rows(&field["options"]).iter().any(|o|o["value"]==s)=>return Err(error()),
                "bool" if !matches!(s,"0"|"1"|"true"|"false")=>return Err(error()),
                _=>{}
            }
        }
        if field["required"]==true&&!(draft&&s.is_empty())&&!required(s){return Err(bad(&format!("필수 설정입니다: {}",text(&field["label"]))))}
        env[k]=json!(s);
    }
    for field in rows(&app["settings"]).iter().filter(|s|s["type"]=="cli-account"){
        let agent=text(&env[text(&field["cliSetting"])]);
        let account=text(&env[text(&field["key"])]);
        if !account.is_empty()&&!accounts::valid(agent,account){
            return Err(bad("선택한 CLI 계정을 찾을 수 없습니다. 계정을 다시 선택하세요."))
        }
    }
    if app["type"]=="url"{
        let source=text(&app["entryUrl"]);
        let invalid=||bad("설정 적용 후 앱 URL을 확인하세요.");
        if source.len()>8192{return Err(invalid())}
        let resolved=VAR.replace_all(source,|m:&regex::Captures|{
            let val=text(&env[&m[1]]);
            (if draft&&val.is_empty()&&rows(&app["settings"]).iter()
                .any(|f|f["key"]==&m[1]&&f["required"]==true){"1"}else{val}).to_owned()
        });
        let url=reqwest::Url::parse(&resolved).map_err(|_|invalid())?;
        if !matches!(url.scheme(),"http"|"https")||url.host_str().is_none()||!url.username().is_empty()||url.password().is_some(){return Err(invalid())}
    }
    Ok(env)
}
