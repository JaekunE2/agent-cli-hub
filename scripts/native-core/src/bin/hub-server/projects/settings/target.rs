use super::*;
fn model(s:&str)->bool{
    s.len()<=120&&s.bytes().all(|b|b.is_ascii_alphanumeric()||b"_.-:/[]".contains(&b))
}
pub(in crate::projects) fn choice(row:&mut V,b:&V,task:bool)->Option<()>{
    cli_fields(row,b,task)?;
    tier::set(row,b)
}
pub(in crate::projects) fn cli_fields(row:&mut V,b:&V,task:bool)->Option<()>{
    if task&&b["account"].is_null(){row["account"]=V::Null}
    else{
        let account=match b.get("account"){None=>"",Some(v)=>v.as_str()?};
        if account.encode_utf16().count()>160||account.chars().any(char::is_control){return None}
        row["account"]=json!(account);
    }
    let m=if b["model"].is_null(){""}else{b["model"].as_str()?.trim()};
    let e=if b["effort"].is_null(){""}else{b["effort"].as_str()?};
    if !model(m)||!matches!(e,""|"minimal"|"low"|"medium"|"high"|"xhigh"|"ultra"|"max"){return None}
    row["model"]=json!(m);
    row["effort"]=json!(e);
    Some(())
}
pub(in crate::projects) fn api(t:&V)->Option<V>{
    if t.get("serviceTier").is_some(){return None}
    let m=t["model"].as_str()?;
    let e=t["effort"].as_str()?;
    match text(&t["agent"]){
        "claude-api" if model(m)&&matches!(e,""|"low"|"medium"|"high"|"xhigh"|"max")=>
            Some(view::pick(t,"agent model effort")),
        "local" if !m.trim().is_empty()&&m.encode_utf16().count()<=200&&!m.chars().any(char::is_control)
            &&matches!(e,"auto"|"off"|"on"|"low"|"medium"|"high"|"xhigh"|"max")=>{
            let id=t["serverId"].as_str()?;
            if id.is_empty()||id.len()>80||matches!(id,"auto"|"default-login")||
                !id.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){return None}
            Some(view::pick(t,"agent serverId model effort"))
        }
        _=>None
    }
}
