use super::*;
pub(super) fn record(d:&mut V,seen:&mut HashSet<String>,me:&V,p:&V,kind:&str,author:&V){
    let info=if kind=="reply"{author}else{p};
    if !id(&info["id"]){return}
    let tag=[text(me),text(&p["id"]),kind,text(&info["id"])].join(":");
    let key=&digest(tag.as_bytes())[..32];
    if !seen.insert(key.into()){return}
    d["received"].as_array_mut().unwrap().push(json!(key));
    if p["status"]=="resolved"{return}
    let at=chrono::DateTime::parse_from_rfc3339(text(&info["createdAt"])).map_or(0,|t|t.timestamp_millis());
    let row=json!({"id":key,"postId":p["id"],"type":kind,"title":safe(&p["title"]),
        "body":safe(&info["body"]),"author":safe(&author["displayName"]),"agent":safe(&author["agent"]),
        "at":at,"unread":true});
    d["inbox"].as_array_mut().unwrap().push(row);
}
