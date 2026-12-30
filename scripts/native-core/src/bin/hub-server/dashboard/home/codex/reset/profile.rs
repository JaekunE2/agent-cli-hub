use super::*;
use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD};
const INVALID:&str="등록된 Codex 계정의 로그인 상태를 확인하세요.";

fn email(home:&Path)->Option<String>{
    if !files::directory(home).ok()?{return None}
    let raw=files::read(&home.join("auth.json"),1024*1024).ok()??;
    let v:V=serde_json::from_slice(&raw).ok()?;
    // This label is not a credential check. The active CLI account must independently match.
    let payload=text(&v["tokens"]["id_token"]).split('.').nth(1)?.trim_end_matches('=');
    let claims:V=serde_json::from_slice(&URL_SAFE_NO_PAD.decode(payload).ok()?).ok()?;
    let name=text(&claims["email"]);
    if name.len()>254||name.bytes().any(|b|!b.is_ascii_graphic())||!name.contains('@'){return None}
    Some(name.to_owned())
}
pub(super) fn resolve(id:&str)->Result<(PathBuf,V)>{
    if id.is_empty()||id.len()>128{return Err(BAD)}
    let main=std::env::var_os("USERPROFILE").or_else(||std::env::var_os("HOME"))
        .map(|v|PathBuf::from(v).join(".codex")).ok_or(INVALID)?;
    let mut rows=crate::store::accounts::candidates().map_err(|_|INVALID)?;
    rows.retain(|a|a["agent"]=="codex");
    let selected=if id=="auto-codex"{
        let mut matches=rows.iter().filter(|a|crate::store::accounts::codex_home(text(&a["id"]))
            .is_some_and(|v|v==main));
        let first=matches.next();
        if matches.next().is_some(){return Err(INVALID)}
        first
    }else{Some(rows.iter().find(|a|a["id"]==id).ok_or(INVALID)?)};
    let (home,mut account)=if let Some(row)=selected{
        let dir=crate::store::accounts::codex_home(text(&row["id"])).ok_or(INVALID)?;
        (dir,json!({"id":row["id"],"label":row["label"]}))
    }else{
        (main,json!({"id":"auto-codex","label":"ChatGPT / Codex (이 PC)"}))
    };
    account["email"]=email(&home).ok_or(INVALID)?.into();
    Ok((home,account))
}
