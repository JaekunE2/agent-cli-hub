use super::*;

pub(in crate::plugins::cleanup) fn number(v:&V,max:u64)->Result<u64>{
    let n=v.as_u64().or_else(||text(v).trim().parse::<u64>().ok()).ok_or(BAD)?;
    if n>max{return Err(BAD)}
    Ok(n)
}

pub(in crate::plugins::cleanup) fn time(value:&V)->Result<chrono::NaiveTime>{
    let raw=text(value);
    if !(4..=5).contains(&raw.len()){return Err(BAD)}
    chrono::NaiveTime::parse_from_str(raw,"%H:%M").map_err(|_|BAD)
}

fn extensions(v:&V)->Result<V>{
    let mut out=vec![];
    for s in v.as_str().ok_or(BAD)?.split(|c:char|c.is_whitespace()||matches!(c,';'|',')){
        if s.is_empty(){continue}
        let value=s.trim_start_matches('*').trim_start_matches('.').to_ascii_lowercase();
        if value.is_empty()||value.len()>20||!value.bytes().all(|c|c.is_ascii_alphanumeric()||b".-_".contains(&c)){return Err(BAD)}
        let item=format!(".{value}");
        if !out.contains(&item){out.push(item)}
    }
    Ok(json!(out))
}

pub(super) fn save(b:V,s:&mut V)->Result<V>{
    if !b.is_object(){return Err(BAD)}
    let file=File::open("config.json")?;
    let mut all=file.read()?.ok_or(INVALID)?;
    let c=&mut all["hubCleanup"];
    if !c["rules"].is_array(){return Err(INVALID)}
    for key in ["min_age_days","stage1_days","stage2_days"]{
        if let Some(v)=b.get(key){c[key]=json!(number(v,3650)?)}
    }
    if let Some(v)=b.get("protect_ext"){c["protect_ext"]=extensions(v)?}
    if let Some(sc)=b.get("schedule"){
        if sc.is_null()||sc==""||sc==false{c.as_object_mut().ok_or(INVALID)?.remove("schedule");}
        else{c["schedule"]=json!({"weekday":number(&sc["weekday"],6)?,"at":time(&sc["at"])?.format("%H:%M").to_string()})}
    }
    for r in rows(&b["rules"]){
        let idx=number(&r["index"],10000)? as usize;
        let rule=c["rules"].get_mut(idx).ok_or(INVALID)?;
        if rule["name"].as_str().unwrap_or(text(&rule["type"]))!=text(&r["name"]){return Err(INVALID)}
        if !r["days"].is_null()&&r["days"]!=""{rule["days"]=json!(number(&r["days"],3650)?)}
    }
    file.save(&all)?;
    note(s,"정리 규칙과 보관 기간을 저장했습니다.".into())?;
    Ok(json!({"ok":true}))
}
