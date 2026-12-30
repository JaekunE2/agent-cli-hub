use super::*;
mod edit;
pub(super) use edit::time;

pub(super) fn settings()->Result<V>{
    let mut all=config()?;
    if !all["hubCleanup"]["rules"].is_array(){return Err(UNKNOWN)}
    Ok(all["hubCleanup"].take())
}
pub(super) fn public(c:&V)->V{
    let fallback=|key:&str,default:u64|c[key].as_u64().unwrap_or(default);
    let list=rows(&c["rules"]).iter().enumerate().map(|(i,v)|json!({
        "index":i,"name":v["name"].as_str().unwrap_or(text(&v["type"])),"type":v["type"],
        "level":v["level"],"days":v["days"],"pattern":v["pattern"],"min_mb":v["min_mb"]
    })).collect::<Vec<_>>();
    json!({"rules":list,"protectExt":rows(&c["protect_ext"]),"protect":rows(&c["protect"]),
        "minAgeDays":fallback("min_age_days",3),"stage1Days":fallback("stage1_days",14),
        "stage2Days":fallback("stage2_days",7)})
}
pub(super) fn apply(op:&str,b:V)->Result<V>{
    let _lock=BUSY.try_lock().map_err(|_|CONFLICT)?;
    let c=settings()?;
    let mut s=load()?;
    match op{
        "settings"=>edit::save(b,&mut s),
        "approve"=>approval::decide(&c,&mut s,&b),
        "restore"=>{
            let term=clean(&b["text"],500);
            if term.is_empty(){return Err(BAD)}
            let r=worker::call(&c,false,&["restore","--text",&term])?;
            note(&mut s,format!("휴지통에서 {}개 복구",rows(&r["restored"]).len()))?;
            Ok(r)
        }
        "archive/restore"=>archive::restore(&c,&mut s,&b),
        "run"|"archive/run"=>{
            if op=="run"{scan::run(&c,&mut s)?}
            else{return archive::run(&c,&mut s,b["dry"].as_bool().ok_or(BAD)?,"manual")}
            Ok(json!({"ok":true}))
        }
        _=>Err(UNKNOWN)
    }
}
