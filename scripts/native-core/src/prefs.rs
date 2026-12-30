use serde_json::{Value as V,json};
pub const THEMES:[&str;6]=["system","light","dark","black","matrix","neural"];
pub const STYLES:[&str;2]=["default","sakuga"];
fn range(v:&V,min:f64,max:f64)->Option<u64>{
    let n=v.as_f64().or_else(||v.as_str()?.trim().parse().ok())?;
    (min..=max).contains(&n).then_some(n as u64)
}
fn next(value:&V,now:i64)->i64{now.max(value.as_i64().unwrap_or_default().saturating_add(1))}
pub fn merge(old:&V,p:&V,now:i64)->V{
    let mut out=old.clone();
    if p["desktopLayout"].is_object(){
        let layout=crate::layout::clean(&p["desktopLayout"]);
        if layout!=old["desktopLayout"]||!old["layoutSavedAt"].is_i64(){
            out["desktopLayout"]=layout;
            out["layoutSavedAt"]=json!(next(&old["layoutSavedAt"],now));
        }
    }
    for (key,min,max) in [("sideStaleDays",0.,365.),("dormantHours",1.,24.),("dailyTokenBudget",0.,1e9)]{
        if let Some(v)=range(&p[key],min,max){out[key]=json!(v)}
    }
    if let Some(groups)=p["sideStaleGroupDays"].as_object(){
        let mut days=json!({});
        for (k,v) in groups{
            if k.is_empty()||k.encode_utf16().count()>100||k=="__proto__"{continue}
            if let Some(n)=range(v,0.,365.){days[k]=json!(n)}
        }
        out["sideStaleGroupDays"]=days
    }
    for (key,choices) in [
        ("theme",&THEMES[..]),("style",&STYLES[..]),
        ("matrixRain",&["auto","soft","still","off"]),
        ("neuralMode",&["both","dendrite","particle"]),
        ("neuralFlow",&["auto","soft","still","off"]),
        ("navEffect",&["plain","ink","full"]),
        ("vfx",&["vivid","subtle","off"]),
        ("motion",&["standard","soft","off"]),
        ("alertCue",&["important","off"])
    ]{
        if p[key].as_str().is_some_and(|v|choices.contains(&v)){out[key]=p[key].clone()}
    }
    if p["style"]=="ascii"{out["theme"]=json!("matrix")}
    if let Some(id)=p["topRightApp"].as_str().filter(|s|(1..=64).contains(&s.len())
        &&s.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b))){
        out["topRightApp"]=json!(id);
    }
    if out!=*old{out["updatedAt"]=json!(next(&old["updatedAt"],now))}
    out
}
