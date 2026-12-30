use super::*;

fn normalize(name:&str)->String{
    name.bytes().take(240).filter(u8::is_ascii_alphanumeric)
        .map(|c|c.to_ascii_lowercase() as char).collect()
}
fn family(id:&str,group:&V)->bool{
    s(&group["name"]).split(|c:char|!c.is_ascii_alphanumeric()).any(|word|{
        match word.to_ascii_lowercase().as_str(){
            "gemini"=>id.starts_with("gemini"),
            "claude"=>id.starts_with("claude"),
            "gpt"=>id.starts_with("gpt"),
            "3p"|"other"=>id.starts_with("claude")||id.starts_with("gpt"),
            _=>false
        }
    })
}
fn group<'a>(groups:&'a [V],model:&str)->Option<&'a V>{
    let id=normalize(model);
    if id.is_empty(){return None}
    groups.iter().find(|g|s(&g["models"]).split(',').take(64).any(|item|{
        let prefix=normalize(item);
        !prefix.is_empty()&&id.starts_with(&prefix)
    })).or_else(||groups.iter().find(|g|family(&id,g)))
}
fn usage(v:&V)->Meter{
    Meter{five:pct(&v["fiveH"]),weekly:pct(&v["weekly"]),..Meter::default()}
}
pub(super) fn cached()->Option<std::sync::Arc<V>>{
    let report=crate::history::policy::load("agy-quota.json")?;
    if report["stale"]==true||!recent(s(&report["fetchedAt"])){return None}
    Some(report)
}
pub(super) fn read(data:&V,model:&str)->Option<Meter>{
    let groups=&list(&data["groups"])[..list(&data["groups"]).len().min(64)];
    if !model.is_empty(){return group(groups,model).map(usage)}
    groups.iter().map(usage).filter(|m|m.used().is_some())
        .min_by(|a,b|a.used().partial_cmp(&b.used()).unwrap_or(std::cmp::Ordering::Equal))
}
