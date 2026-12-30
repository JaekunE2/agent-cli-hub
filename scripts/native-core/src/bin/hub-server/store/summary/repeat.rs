use super::*;
pub(super) fn valid_id(id:&str)->bool{
    id.starts_with("run-")||id.len()==64&&id.bytes().all(|b|b.is_ascii_hexdigit())
}
pub(crate) fn automatic(a:&V)->bool{
    let set=|key:&str|!text(&a[key]).trim().is_empty();
    set("id")&&text(&a["id"]).len()<=128&&a["useGpuQueue"]!=true&&
        rows(&a["params"]).iter().all(|p|!p["default"].is_null()&&p["default"]!="")&&
        match text(&a["kind"]){
            "local"=>set("prompt")&&set("serverId")&&set("model"),
            "command"=>set("cmd"),
            "pipeline"=>set("cmd")&&!set("prompt"),
            _=>false
        }
}
pub(super) fn suggest(app:&V,a:&V,count:usize,last:i64)->Option<V>{
    if count<3||!automatic(a){return None}
    let zone=jiff::tz::TimeZone::try_system().ok()?;
    let time=jiff::Timestamp::from_millisecond(last).ok()?.to_zoned(zone.clone());
    Some(json!({"appId":app["id"],"actionId":a["id"],"title":app["name"],"action":a["label"],
        "count":count,"last":last,"hour":time.hour(),"minute":time.minute(),"timeZone":zone.iana_name()?}))
}

