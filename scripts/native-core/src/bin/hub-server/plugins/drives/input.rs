use super::*;
pub(in crate::plugins) fn path(raw:&str,folder:bool)->Result<String>{
    let path=raw.replace('\\',"/");
    let path=path.trim_end_matches('/');
    if path.is_empty()&&folder{return Ok(String::new())}
    if path.len()>4096||path.chars().any(char::is_control){return Err(BAD)}
    for n in path.split('/'){
        let stem=n.split('.').next().unwrap_or("").trim().to_ascii_lowercase();
        if n.is_empty()||n.len()>255||n.ends_with([' ','.'])||n.contains([':','*','?','"','<','>','|'])||
            matches!(stem.as_str(),"con"|"aux"|"prn"|"nul"|"conin$"|"conout$")||
            stem.len()==4&&(stem.starts_with("com")||stem.starts_with("lpt"))&&stem.as_bytes()[3].is_ascii_digit(){
            return Err(BAD)
        }
    }
    Ok(path.to_owned())
}

pub(super) fn body(op:&str,b:&V)->Result<V>{
    let value=|s:&str|path(text(&b[s]),false);
    Ok(match op{
        "mkdir"|"delete"=>json!({"path":value("path")?}),
        "move"=>json!({"from":value("from")?,"to":value("to")?}),
        "job/status"=>{
            let state=text(&b["state"]);
            let phase=match state{
                "진행전"=>"","진행중"=>"running","진행완료"|"오류"=>"done",_=>return Err(BAD)
            };
            let mut v=json!({"path":value("path")?,"state":state,"phase":phase});
            if b["msg"].is_string(){v["msg"]=json!(clean(&b["msg"],1500))}
            if b["rename"].is_string(){
                let next=value("rename")?;
                if next.contains('/'){return Err(BAD)}
                v["rename"]=json!(next)
            }
            v
        },
        _=>return Err(UNKNOWN),
    })
}
