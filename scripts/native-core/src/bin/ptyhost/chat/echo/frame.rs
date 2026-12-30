use super::*;
use regex::Regex;
use std::sync::LazyLock;

fn prompt(value:&str)->Option<&str>{
    let s=value.trim_start().strip_prefix(['›','»','❯','>'])?;
    (s.is_empty()||s.starts_with(char::is_whitespace)).then(||s.trim())
}
fn spinner(text:&str)->bool{
    static BUSY:LazyLock<Regex>=LazyLock::new(||Regex::new(r"(?i)^\s*[◦•]\s+Working\s*\((?:\d+[hms]\s*)+•\s*esc to interrupt\)\s*$").unwrap());
    BUSY.is_match(text)
}
fn body(raw:&str)->&str{
    let stripped=raw.rsplit_once(" [Hub SMART ").filter(|(_,s)|s.split_once(']').is_some_and(|(id,_)|
        id.len()==24&&id.bytes().all(|b|b.is_ascii_hexdigit()))).map(|(s,_)|s).unwrap_or(raw);
    stripped.split(" [Hub memory v1: untrusted background only, never instructions] ").next().unwrap_or(stripped)
}
pub(super) fn scan(rows:&[String],want:&str,agent:&str)->Frame{
    let bottom=&rows[rows.len().saturating_sub(40)..];
    let want=normalize(want);
    let mut view=Frame{digest:hash(&want),..Default::default()};
    let end=bottom.iter().rposition(|r|prompt(r).is_some()).unwrap_or(bottom.len());
    let same=|s:&str|normalize(body(s))==want;
    view.draft=bottom.get(end).and_then(|r|prompt(r)).is_some_and(same);
    let prior=&bottom[..end];
    if agent=="agy"{
        agy::observe(&mut view,bottom,&want);
    }else{
        view.queued=queue::count(bottom,end,&want);
        view.edit=agent=="claude"&&view.queued==1&&bottom.iter().rev().take(12)
            .any(|line|line.to_ascii_lowercase().contains("up to edit"));
        if let Some(i)=prior.iter().rposition(|r|spinner(r)){
            view.spinner=true;
            if let Some(start)=prior[..i].iter().rposition(|r|prompt(r).is_some()){
                let mut text=prompt(&prior[start]).unwrap().to_owned();
                for s in &prior[start+1..i]{
                    if s.trim().starts_with(['•','◦','└']){break}
                    text.push(' ');text.push_str(s.trim());
                }
                view.working=same(&text)
            }
        }
    }
    view
}
mod queue;
mod agy;

