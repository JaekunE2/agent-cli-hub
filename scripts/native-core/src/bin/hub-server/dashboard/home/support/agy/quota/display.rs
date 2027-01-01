use super::*;
pub(super) fn stale(data:&V)->bool{
    let age=chrono::DateTime::parse_from_rfc3339(text(&data["fetchedAt"]))
        .ok().map(|date|crate::usage::millis().saturating_sub(date.timestamp_millis()));
    data["stale"]==true||rows(&data["groups"]).is_empty()||age.is_none_or(|n|!(0..180000).contains(&n))
}
pub(super) fn quota(data:&V,relay:bool)->V{
    if !data.is_object(){return V::Null}
    let mut view=json!({});
    if !relay{view["account"]=json!(email(text(&data["account"])))}
    if chrono::DateTime::parse_from_rfc3339(text(&data["fetchedAt"])).is_ok(){
        view["fetchedAt"]=data["fetchedAt"].clone()
    }
    let mut groups=vec![];
    for v in rows(&data["groups"]).iter().take(64){
        let mut row=json!({});
        for key in ["fiveH","weekly","fiveHRem","weeklyRem"]{
            if let Some(n)=v[key].as_f64().filter(|n|(0.0..=100.).contains(n)){row[key]=json!(n)}
        }
        if row["fiveH"].is_null()&&row["weekly"].is_null(){continue}
        for key in ["name","fiveHReset","weeklyReset","fiveHResetAt","weeklyResetAt"]{
            let s=text(&v[key]);
            if relay&&!match key{
                "fiveHResetAt"|"weeklyResetAt"=>chrono::DateTime::parse_from_rfc3339(s).is_ok(),
                "name"=>crate::dashboard::relay::caption(s),
                _=>s=="Quota available"||s.bytes().all(|x|x.is_ascii_digit()||b" dhm".contains(&x)),
            }{continue}
            if !s.is_empty()&&s.len()<=140&&!s.contains(['@','\\','/'])&&
                !s.chars().any(char::is_control)&&crate::redaction::clean(s,"")==s{row[key]=json!(s)}
        }
        if !relay{row["models"]=json!(text(&v["models"]).chars().take(2048).collect::<String>())}
        groups.push(row)
    }
    view["groups"]=V::Array(groups);
    view
}
