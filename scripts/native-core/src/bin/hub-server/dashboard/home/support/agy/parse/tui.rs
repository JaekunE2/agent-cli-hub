use super::*;
use regex::Regex;
use std::sync::LazyLock;

// Some CLI versions still print a text quota table for the fixed /usage request.
pub(super) fn read(raw:&str)->Option<(&'static str,Option<String>,Vec<V>)>{
    static PERCENT:LazyLock<Regex>=LazyLock::new(||Regex::new(r"([0-9]+(?:\.[0-9]+)?)%").unwrap());
    if !raw.to_ascii_lowercase().contains("models & quota"){return None}
    let mut groups:Vec<V>=vec![];
    let mut account=None;
    let mut metric="";
    let lines:Vec<_>=raw.lines().map(str::trim).take(1024).collect();
    for (i,&line) in lines.iter().enumerate(){
        if line.is_empty()||line.len()>4096{continue}
        let lower=line.to_ascii_lowercase();
        if lower.starts_with("account:"){account=email(&line[8..]);continue}
        if line.bytes().next().is_some_and(|b|b.is_ascii_alphanumeric())&&
            line.bytes().all(|b|b.is_ascii_uppercase()||b.is_ascii_digit()||b" ._-".contains(&b))&&
            !matches!(line,"QUOTA"|"MODELS")&&lines[i+1..].iter().take(4).any(|s|{
                let s=s.to_ascii_lowercase();
                s.contains("models within")||s.contains("weekly limit")||s.contains("five hour limit")
            }){
            if groups.len()>=64{break}
            let Some(name)=label(line)else{continue};
            groups.push(json!({"name":name,"models":""}));
            metric="";
            continue
        }
        let Some(g)=groups.last_mut()else{continue};
        if lower.starts_with("models within this group:"){g["models"]=json!(models(line));continue}
        if lower.contains("weekly limit"){metric="weekly"}
        if lower.contains("five hour limit"){metric="5h"}
        if metric.is_empty(){continue}
        if let Some(n)=PERCENT.captures(line).and_then(|c|c[1].parse::<f64>().ok()).filter(|n|n.is_finite()){
            bucket(g,metric,n,"")
        }
        if let Some(hint)=lower.strip_prefix("refreshes in ").filter(|s|
            s.len()<48&&s.bytes().all(|b|b.is_ascii_digit()||b" dhms".contains(&b))){
            g[if metric=="5h"{"fiveHReset"}else{"weeklyReset"}]=json!(hint)
        }
    }
    Some(("tui",account,groups))
}
