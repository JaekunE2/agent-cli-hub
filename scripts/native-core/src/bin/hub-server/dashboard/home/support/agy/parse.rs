use super::*;
mod plain;
mod tui;
#[test]
fn agy_legacy_usage_formats(){
    let tsv=parse("Gemini Models\tFive Hour Limit\t62.5%\nGemini Models\tWeekly Limit\t50%").unwrap();
    assert_eq!(tsv["groups"][0]["fiveH"],37.5);
    let tui=parse("Models & Quota\nAccount: test@example.test\nGEMINI MODELS\nFive Hour Limit\n62.5%\nWeekly Limit\n50%").unwrap();
    assert_eq!(tui["groups"],tsv["groups"]);
    assert!(parse("Account: test@example.test\n5%").is_none());
}

fn label(raw:&str)->Option<String>{
    let input=raw.trim().to_ascii_uppercase();
    let value=input.strip_suffix(" MODELS").unwrap_or(&input).trim();
    (!value.is_empty()&&value.len()<=120&&value.chars().all(|c|
        c.is_alphanumeric()||" .+-_/:()".contains(c))).then(||value.to_owned())
}
fn number(v:&V)->Option<f64>{
    v.as_f64().or_else(||text(v).parse().ok()).filter(|p|p.is_finite())
}
pub(super) fn bucket(g:&mut V,window:&str,pct:f64,date:&str){
    let key=match window.trim().to_ascii_lowercase().as_str(){
        "5h"|"five hour"|"five hour limit"=>"fiveH",
        "weekly"|"weekly limit"=>"weekly",
        _=>return
    };
    let remaining=(pct.clamp(0.,100.)*10.).round();
    g[key]=json!((1000.-remaining)/10.);
    g[format!("{key}Rem")]=json!(remaining/10.);
    if let Ok(stamp)=chrono::DateTime::parse_from_rfc3339(date.trim()){
        let mins=stamp.timestamp_millis().saturating_sub(crate::usage::millis())/60000;
        g[format!("{key}ResetAt")]=json!(stamp.to_rfc3339());
        g[format!("{key}Reset")]=if mins>0&&remaining<1000.{
            json!(format!("{}h {}m",mins/60,mins%60))
        }else{json!("Quota available")};
    }
}
fn models(raw:&str)->String{
    raw.lines().filter_map(|s|s.split_once(':'))
        .find(|(name,_)|name.trim().eq_ignore_ascii_case("Models within this group"))
        .map(|(_,v)|v.trim()).filter(|s|s.len()<=2048&&s.chars().all(|c|
            c.is_alphanumeric()||" .,()-_+:/".contains(c))).unwrap_or_default().to_owned()
}
pub(super) fn known(g:&V)->bool{g["fiveH"].is_number()||g["weekly"].is_number()}
pub(super) fn parse(raw:&str)->Option<V>{
    let (name,account,mut groups)=plain::structured(raw).or_else(||plain::lines(raw))
        .filter(|(_,_,g)|g.iter().any(known)).or_else(||tui::read(raw))?;
    groups.retain(known);
    if groups.is_empty(){return None}
    Some(json!({"groups":groups,"account":account,"source":name,"fetchedAt":chrono::Utc::now().to_rfc3339()}))
}
