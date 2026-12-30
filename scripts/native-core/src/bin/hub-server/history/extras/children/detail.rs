use super::*;
pub(super) fn clean(s:&str)->String{
    static PRIVATE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"(?i)[a-z]:[\\/]|/(?:Users|home)/|https?://\S+@").unwrap());
    if PRIVATE.is_match(s){"[개인 경로 생략]".into()}else{crate::redaction::clean(s,"")}
}
pub(super) fn view(q:&Params,r:&V,scope:&str,remote:bool,mut events:Vec<V>)->Result<V>{
    let get=|k:&str|if remote{clean(text(&r[k]))}else{text(&r[k]).to_owned()};
    if let Some(id)=r["targetSessionId"].as_str().filter(|id|files::valid(id)){
        let p=Params::from([("id".into(),id.into()),("limit".into(),"100".into())]);
        if let Some(body)=transcript::read(&p,remote){
            for (i,m) in list(&body["messages"]).iter().enumerate(){
                let message=text(&m["text"]).chars().take(4000).collect::<String>();
                events.push(json!({"id":i.to_string(),"ts":m["ts"],"type":m["role"],
                    "text":if remote{clean(&message)}else{message}}));
            }
        }
    }
    let latest=events.iter().rev().find(|e|e["type"]=="assistant").map(|e|text(&e["text"]).to_owned());
    let mut out=json!({"ok":true,"prompt":get("prompt"),"lastMessage":latest.unwrap_or_else(||get("lastMessage")),
        "status":r["status"],"events":events});
    let tag=crate::remote_rows::hash(out.to_string().as_bytes());
    if param(q,"revision")==tag{return Ok(json!({"unchanged":true,"revision":tag}))}
    out["revision"]=json!(tag);
    pack(&format!("{scope}:{}",text(&r["id"])),q,&mut out,"events");
    Ok(out)
}
