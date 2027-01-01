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
    if let Some(raw)=p.get("shortcuts"){
        if raw.is_null(){
            if let Some(obj)=out.as_object_mut(){obj.remove("shortcuts");}
        }else if let Some(map)=raw.as_object(){
            let mut cleaned=serde_json::Map::new();
            for (k,v) in map{
                if cleaned.len()>=64{break}
                if k.is_empty()||k.len()>48||matches!(k.as_str(),"__proto__"|"constructor"|"prototype")
                    ||!k.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b)){continue}
                let Some(raw)=v.as_str()else{continue};
                let chord=raw.trim(); // An explicit empty binding disables this action.
                if !raw.is_empty()&&chord.is_empty()||chord.chars().count()>40||chord.chars().any(char::is_control){continue}
                cleaned.insert(k.clone(),json!(chord));
            }
            if cleaned.is_empty(){
                if let Some(obj)=out.as_object_mut(){obj.remove("shortcuts");}
            }else{
                out["shortcuts"]=V::Object(cleaned);
            }
        }
    }
    if out!=*old{out["updatedAt"]=json!(next(&old["updatedAt"],now))}
    out
}

#[cfg(test)]
mod tests{
    use super::merge;
    use serde_json::json;

    #[test]
    fn shortcuts_whitelist_validation_and_clear(){
        let old=json!({"theme":"dark"});
        let mut patch=json!({
            "cmd.open":"  Ctrl+K  ",
            "nav_home":"Alt+1",
            "__proto__":"Ctrl+P",
            "constructor":"Ctrl+C",
            "prototype":"Ctrl+X",
            "bad space":"Ctrl+B",
            "empty_chord":"   ",
            "disabled":"",
            "too_long_chord":"x".repeat(41),
            "non_str":123
        });
        patch.as_object_mut().unwrap().insert("a".repeat(49),json!("Ctrl+L"));
        let merged=merge(&old,&json!({"shortcuts":patch}),100);
        assert_eq!(merged["shortcuts"],json!({"cmd.open":"Ctrl+K","nav_home":"Alt+1","disabled":""}));
        assert_eq!(merged["updatedAt"],100);

        // Omitting shortcuts preserves existing map
        let kept=merge(&merged,&json!({"theme":"light"}),200);
        assert_eq!(kept["shortcuts"],merged["shortcuts"]);

        // Cap at 64 entries
        let mut many=serde_json::Map::new();
        for i in 0..80{many.insert(format!("act.{i}"),json!("Ctrl+A"));}
        let capped=merge(&old,&json!({"shortcuts":many}),300);
        assert_eq!(capped["shortcuts"].as_object().unwrap().len(),64);

        // Null clears shortcuts
        let cleared=merge(&merged,&json!({"shortcuts":null}),400);
        assert!(cleared.get("shortcuts").is_none());

        // Empty object clears shortcuts
        let cleared_empty=merge(&merged,&json!({"shortcuts":{}}),500);
        assert!(cleared_empty.get("shortcuts").is_none());
    }
}
