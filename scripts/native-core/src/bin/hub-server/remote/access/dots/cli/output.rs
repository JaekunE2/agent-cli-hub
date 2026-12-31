use super::*;
mod scope;
pub(super) fn dots(raw:&V)->Result<V>{
    if !raw.is_array(){return Err(OFFLINE)}
    let v:Vec<_>=rows(raw).iter().filter(|d|profiles::dot_id(text(&d["id"]))).take(256).map(|d|{
        let p=&d["messaging_room_preview"]["message_preview"];
        let name=d["display_name"].as_str().or(d["name"].as_str()).unwrap_or("Dot");
        let avatar=text(&d["avatar_url"]);
        json!({"id":d["id"],"name":name,"avatarUrl":if avatar.starts_with("https://"){avatar}else{""},
            "status":if d["is_paused"]==true{"paused"}else{d["status"].as_str().unwrap_or("active")},
            "isPrimary":d["is_primary"]==true,"preview":text(&p["preview"]),
            "updatedAt":p["latest_item_timestamp"].as_str().unwrap_or(text(&d["updated_at"]))})
    }).collect();
    Ok(json!({"ok":true,"dots":v}))
}
pub(super) fn messages(t:&Target,raw:&V)->Result<V>{
    let mut list=vec![];
    let mut relay=false;
    let messages=raw["messages"].as_array().ok_or(OFFLINE)?;
    for m in messages{
        if m["deleted_at"].is_string(){continue}
        let s=m["content"]["text"].as_str().unwrap_or(text(&m["preview"])).trim();
        if s.is_empty(){continue}
        let dot=text(&m["account_user_id"]).starts_with("calpico-member-");
        let mut v=json!({"id":text(&m["id"]),"from":if dot{"dot"}else{"user"},"text":s,"createdAt":m["created_at"]});
        if !dot{relay=s.starts_with("공동 작업 요청 · ")}
        if !matches!(text(&m["message_metadata"]["turn_trigger"]),""|"chatgpt_messaging"){
            v["unsolicited"]=true.into();
        }else if relay&&dot{v["relay"]=true.into()}
        list.push(v);
    }
    scope::apply(&mut list);
    Ok(json!({"ok":true,"dotId":t.dot,"relayKey":t.key,"name":text(&raw["name"]),"messages":list}))
}
