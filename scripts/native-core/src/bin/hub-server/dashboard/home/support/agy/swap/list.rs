use super::*;
use regex::Regex;
use std::sync::LazyLock;
mod meter;

fn clean(s:&str)->&str{
    let s=s.trim();
    if s.len()>120||s.contains(['@','\\','<','>'])||s.chars().any(char::is_control)||
        crate::redaction::clean(s,"")!=s{""}else{s}
}
pub(super) fn parse(raw:&str)->Option<Vec<V>>{
    static ANSI:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\x1b\[[0-?]*[ -/]*[@-~]").unwrap());
    static ACCOUNT:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?i)^([○●*])\s+\[([0-9]+)\]\s+(?:\[[^]]*\]\s+)?(.+?)\s+<([^>\s]+)>\s*(\(active\))?$").unwrap());
    let mut items:Vec<V>=vec![];
    let mut group=V::Null;
    let finish=|item:&mut V,g:&mut V|{
        if parse::known(g)&&rows(&item["groups"]).len()<64{
            item["groups"].as_array_mut().unwrap().push(g.take());
        }
        *g=V::Null;
    };
    for line in ANSI.replace_all(raw,"").lines().map(str::trim).filter(|s|!s.is_empty()){
        if let Some(m)=ACCOUNT.captures(line){
            if let Some(row)=items.last_mut(){finish(row,&mut group)}
            let address=email(&m[4])?;
            let slot=m[2].parse::<u32>().ok()?;
            if items.len()>=128||items.iter().any(|v|v["email"]==address||v["slot"]==slot){return None}
            items.push(json!({"id":format!("agyswap:{address}"),"slot":slot,"name":clean(&m[3]),
                "email":address,"active":&m[1]!="○"||m.get(5).is_some(),"groups":[]}));
            continue
        }
        let Some(row)=items.last_mut()else{continue};
        if meter::apply(&mut group,line){continue}
        finish(row,&mut group);
        let s=line.trim_start_matches('↳').trim();
        if let Some(txt)=s.strip_prefix("Status:"){
            if let Some((plan,msg))=txt.trim().strip_prefix('[').and_then(|v|v.split_once(']')){
                row["plan"]=json!(clean(plan));
                row["statusText"]=json!(clean(msg))
            }
        }else if !clean(s).is_empty(){group=json!({"name":s})}
    }
    if let Some(row)=items.last_mut(){finish(row,&mut group)}
    (items.iter().filter(|r|r["active"]==true).count()<=1).then_some(items)
}
