use super::{V,json,slot,preview,input};
mod target;
pub type Problem=(&'static str,&'static str);
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn valid(v:&V,max:usize)->bool{
    let s=text(v);
    !s.trim().is_empty()&&s.encode_utf16().count()<=max&&!s.contains('\0')
}
fn verification(v:&V)->std::result::Result<V,Problem>{
    let path=text(&v["path"]).trim();
    let ext=path.to_ascii_lowercase();
    if !valid(&v["path"],260)||!valid(&v["behavior"],500)||path.starts_with(['/','\\'])||
        path.chars().any(|c|c==':'||c.is_ascii_control())||path.split(['/','\\']).any(|s|s=="..")||
        ![".test.js",".test.mjs",".test.cjs"].iter().any(|e|ext.ends_with(e)){
        return Err(("INVALID_SCHEDULE","작업 폴더 안의 상대 테스트 경로와 기대 동작이 필요합니다."))
    }
    Ok(json!({"path":path,"behavior":text(&v["behavior"]).trim()}))
}
pub fn parse(v:&V,prev:&V,now:i64)->std::result::Result<V,Problem>{
    let field=|k:&str|v.get(k).or_else(||prev.get(k));
    let mut out=json!({"overlap":"skip","misfire":"skip","timeoutSec":900});
    for k in ["name","prompt","overlap","misfire","timeoutSec","trigger"]{
        if let Some(s)=field(k){out[k]=s.clone()}
    }
    if !valid(&out["name"],120)||!matches!(text(&out["overlap"]),"skip"|"queue"|"replace")||
        !matches!(text(&out["misfire"]),"skip"|"run_once")||!matches!(out["timeoutSec"].as_u64(),Some(30..=3600)){
        return Err(("INVALID_SCHEDULE","Invalid schedule fields"))
    }
    if let Some(t)=v.get("trigger"){
        let err=|msg|("INVALID_TRIGGER",msg);
        let trigger=preview::normalize(t,now).map_err(err)?;
        if trigger["kind"]!="event"{slot(&trigger,now,None,false).map_err(err)?;}
        out["trigger"]=trigger;
    }
    if out["trigger"].is_null(){return Err(("INVALID_TRIGGER","A trigger is required"))}
    if let Some(check)=field("verification").filter(|x|!x.is_null()){
        out["verification"]=verification(check)?;
    }
    let t=field("target").unwrap_or(&V::Null);
    out["target"]=target::parse(t,&mut out)?;
    Ok(out)
}
