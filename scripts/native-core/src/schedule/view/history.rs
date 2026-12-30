use super::*;
use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD as B64};

pub fn key(r:&V)->(&str,&str){(text(&r["createdAt"]),text(&r["id"]))}
fn cursor(k:(&str,&str))->String{B64.encode(json!(k).to_string())}
fn decode(s:&str)->Option<(String,String)>{
    if s.len()>128{return None}
    let (at,id):(String,String)=serde_json::from_slice(&B64.decode(s).ok()?).ok()?;
    let ms=chrono::DateTime::parse_from_rfc3339(&at).ok()?.timestamp_millis();
    if iso(ms).ok()?!=at||!crate::schedule::input::uuid(&id)||
        cursor((&at,&id))!=s{return None}
    Some((at,id))
}
pub fn page<'a>(rows:impl Iterator<Item=&'a V>,limit:Option<&str>,before:Option<&str>,local:bool)->Result<V>{
    let raw=limit.unwrap_or("50");
    let n=raw.parse::<usize>().ok().filter(|n|(1..=100).contains(n)&&n.to_string()==raw)
        .ok_or("INVALID_LIMIT")?;
    let bound=before.map(|s|decode(s).ok_or("INVALID_CURSOR")).transpose()?;
    let mut selected:Vec<_>=rows.filter(|r|bound.as_ref().is_none_or(|(at,id)|
        key(r)<(at.as_str(),id.as_str()))).collect();
    let more=selected.len()>n;
    if more{
        selected.select_nth_unstable_by(n,|a,b|key(b).cmp(&key(a)));
        selected.truncate(n);
    }
    selected.sort_unstable_by(|a,b|key(b).cmp(&key(a)));
    let next=more.then(||cursor(key(selected[n-1])));
    let items:Vec<_>=selected.into_iter().map(|r|run(r,local)).collect();
    Ok(json!({"items":items,"nextCursor":next}))
}
