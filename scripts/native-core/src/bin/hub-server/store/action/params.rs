use super::*;
use std::sync::LazyLock;
static VAR:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"\{\{([a-zA-Z0-9_.-]+)\}\}").unwrap());

pub(super) fn files(vars:&mut V,list:&V){
    vars["latestViewFile"]=json!(text(&list["views"][0]["path"]));
    vars["latestDataFile"]=json!(text(&list["data"][0]["path"]));
}
pub(super) fn values(app:&V,action:&V,list:&V,input:&V)->Result<V,Fail>{
    let invalid=||bad("작업에 선언된 매개변수와 입력값을 확인하세요.");
    let defs=rows(&action["params"]);
    if defs.len()>64||!input.is_null()&&input.as_object().is_none_or(|m|
        m.keys().any(|k|!defs.iter().any(|p|p["key"]==k.as_str()))){return Err(invalid())}
    let mut vars=json!({"cwd":app["cwd"]});
    files(&mut vars,list);
    for field in defs{
        let key=text(&field["key"]);
        if key.is_empty()||key.len()>100||vars.get(key).is_some()||
            !key.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b)){return Err(invalid())}
        let value=input.get(key).unwrap_or(&field["default"]);
        let s=match value{
            V::String(s)=>s.clone(),V::Number(_)|V::Bool(_)=>value.to_string(),
            V::Null=>String::new(),_=>return Err(invalid()),
        };
        if s.len()>4096||s.contains('\0')||field["required"]==true&&s.trim().is_empty(){return Err(invalid())}
        vars[key]=json!(s);
    }
    Ok(vars)
}
pub(super) fn expand(raw:&str,vars:&V,shell:bool)->Result<String,Fail>{
    if raw.len()>32768||VAR.find_iter(raw).take(129).count()>128{
        return Err(bad("앱 작업 템플릿이 너무 큽니다."))
    }
    let mut invalid=false;
    let result=VAR.replace_all(raw,|m:&regex::Captures|{
        let v=text(&vars[&m[1]]);
        if shell&&(vars.get(&m[1]).is_none()||v.chars().any(|c|
            !c.is_alphanumeric()&&!r" _.:/\,@+-".contains(c))){invalid=true}
        v.to_owned()
    });
    if invalid||result.len()>64000||result.contains('\0'){
        return Err(bad("명령에 직접 넣을 수 없는 값입니다. APP_PARAM_ 환경 변수를 사용하세요."))
    }
    Ok(result.into_owned())
}
