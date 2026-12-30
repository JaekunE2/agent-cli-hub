use super::*;
use chrono::{Datelike,Months};
pub mod claude;
pub mod codex;
pub mod cursor;
pub mod api;

pub fn pct(p:f64)->f64{(p.clamp(0.,100.)*10.).round()/10.}
fn iso(d:DateTime<Utc>)->String{d.to_rfc3339_opts(SecondsFormat::Millis,true)}
fn stamp(t:f64)->V{json!(DateTime::<Utc>::from_timestamp_millis((t*1000.) as i64).map(iso))}
fn title(s:&str)->String{
    let mut chars=s.chars();
    chars.next().map(|c|c.to_uppercase().collect::<String>()+chars.as_str()).unwrap_or_default()
}
fn grouped(n:f64)->String{
    let raw=n.to_string();
    let (first,rest)=raw.split_once('.').unwrap_or((&raw,""));
    let mut amount=String::new();
    for (i,c) in first.chars().enumerate(){
        if i>0&&(first.len()-i)%3==0{amount.push(',')}
        amount.push(c)
    }
    if !rest.is_empty(){amount.push('.');amount.push_str(rest)}
    amount
}
pub fn labels(en:bool)->Vec<String>{
    let names=if en{["5-hour session","Weekly (all models)","Weekly (Fable)","Weekly (Opus)","Weekly (Sonnet)","Weekly ("]}
        else{["5시간 세션","주간 (전체 모델)","주간 (Fable)","주간 (Opus)","주간 (Sonnet)","주간 ("]};
    names.map(String::from).into()
}
