use serde_json::{json,Map,Value as V};
const KEYS:[&str;5]=["five_hour","seven_day","seven_day_fable","seven_day_opus","seven_day_sonnet"];

fn row(name:&str,v:&V,key:&str)->V{
    let mut r=json!({"name":name});
    if let Some(p)=v.get(key){r["usedPercent"]=p.clone()}
    if let Some(t)=v.get("resets_at"){r["resetsAt"]=t.clone()}
    r
}
pub fn collect(usage:&V,labels:&[String])->Vec<V>{
    let mut meters=Map::new();
    for limit in usage["limits"].as_array().into_iter().flatten(){
        let Some(kind)=limit["kind"].as_str().filter(|k|!k.is_empty()) else{continue};
        let scope=&limit["scope"];
        let model=&scope["model"];
        let id=model["id"].as_str().unwrap_or("");
        let family=model["family"].as_str().unwrap_or("");
        let label=[model,&model["display_name"],&model["id"],&scope["surface"]]
            .into_iter().filter_map(V::as_str).find(|s|!s.is_empty()).unwrap_or(kind);
        let group=limit["group"].as_str().unwrap_or("");
        let key=usage_bucket(kind.into(),group.into(),format!("{label} {id} {family}"));
        let name=match KEYS.iter().position(|&k|k==key){
            Some(i)=>labels[i].clone(),
            None if key=="weekly"=>format!("{}{label})",labels[5]),
            None=>label.to_owned()
        };
        meters.insert(name.clone(),row(&name,limit,"percent"));
    }
    let mut out=vec![];
    for (&key,name) in KEYS.iter().zip(labels){
        let meter=meters.shift_remove(name);
        if usage[key].is_object()&&meter.as_ref().is_none_or(|m|m["usedPercent"].is_null()){
            out.push(row(name,&usage[key],"utilization"));
        }else if let Some(value)=meter{out.push(value)}
    }
    out.extend(meters.into_iter().map(|(_,v)|v));
    out
}
pub fn usage_bucket(kind: String, group: String, scope: String) -> String {
    let lower = kind.to_ascii_lowercase();
    let weekly = group == "weekly"
        || ["weekly", "seven_day"].iter().any(|prefix| {
            lower
                .strip_prefix(prefix)
                .is_some_and(|s| s.is_empty() || s.starts_with('_'))
        });
    match kind.as_str() {
        "session" => "five_hour",
        "weekly_all" => "seven_day",
        _ if weekly
            && (lower.contains("fable") || scope.to_ascii_lowercase().contains("fable")) =>
        {
            "seven_day_fable"
        }
        "five_hour" | "seven_day" | "seven_day_fable" | "seven_day_opus" | "seven_day_sonnet" => {
            &kind
        }
        _ if weekly => "weekly",
        _ => "",
    }
    .to_owned()
}
