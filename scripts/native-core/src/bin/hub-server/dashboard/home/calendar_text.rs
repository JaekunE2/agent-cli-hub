use super::*;
use regex::Regex;
use sha1::{Digest,Sha1};
use std::{sync::LazyLock,collections::HashSet};
macro_rules! pattern{($name:ident,$pat:literal)=>{static $name:LazyLock<Regex>=LazyLock::new(||Regex::new($pat).unwrap());}}
pattern!(TASK,r"^\s*- \[([ xX])\] (.*)$");
pattern!(DUE,r"@due\((\d{4}-\d{2}-\d{2})\)");
pattern!(BOLD,r"\*\*(.+?)\*\*");
pattern!(TAG,r"#([^\s#@]+)");
pattern!(WHO,r"@who\(([^)]*)\)");
pattern!(META,r"@\w+\([^)]*\)");
pattern!(LABEL,r"[#@]\S+");
fn plain(s:&str)->String{s.replace("**","").replace('`',"").trim().into()}
fn sha(s:&str)->String{crate::hex(&Sha1::digest(s.as_bytes()))[..12].to_owned()}
pub(super) fn key(s:&str)->String{format!("todo:{}",sha(s))}
pub(super) fn matches(s:&str,id:&str)->bool{
    TASK.captures(s).is_some_and(|m|key(&m[2])==id)
}
pub(super) fn parse(s:&str)->Vec<V>{
    let mut items=vec![];
    let (mut section,mut paper)=(String::new(),String::new());
    for (i,line) in s.lines().enumerate(){
        if let Some(t)=line.strip_prefix("## "){section=plain(t);paper.clear();continue}
        if let Some(t)=line.strip_prefix("### "){
            let name=t.split_once('.').filter(|(n,_)|n.parse::<usize>().is_ok()).map_or(t,|(_,p)|p);
            paper=plain(name.split(" — ").next().unwrap_or_default());continue
        }
        if let Some(rest)=line.strip_prefix("**일정**"){
            for part in rest.split('·'){
                let Some((title,date))=part.trim().split_once('=')else{continue};
                let Some(date)=date.trim().get(..10).filter(|s|calendar::date(s))else{continue};
                let id=format!("ms:{}",sha(&format!("{paper}|{}",title.trim())));
                items.push(json!({"kind":"milestone","id":id,"section":section,"paper":paper,
                    "title":format!("{} · {}",short(&paper),title.trim()),"date":date}))
            }
        }
        if let Some(row)=task(line,i,&section,&paper){items.push(row)}
    }
    let days:HashSet<_>=items.iter().filter(|v|v["kind"]=="task").map(|v|(v["paper"].to_string(),v["date"].to_string())).collect();
    items.retain(|v|v["kind"]!="milestone"||!days.contains(&(v["paper"].to_string(),v["date"].to_string())));
    items
}
fn short(s:&str)->String{
    let t=s.split(['(','→','—']).next().unwrap_or("").replacen(':',"",1);
    let p=t.trim();
    if p.chars().count()>24{p.chars().take(23).collect::<String>()+"…"}else{p.into()}
}
fn task(line:&str,i:usize,section:&str,paper:&str)->Option<V>{
    let m=TASK.captures(line)?;
    let s=&m[2];
    let d=DUE.captures(s)?;
    let (name,rest)=s.split_once(" — ").unwrap_or((s,""));
    let title=BOLD.captures(s).map_or_else(||plain(&LABEL.replace_all(name,"")),|v|plain(&v[1]));
    let label=if paper.is_empty(){title}else{format!("{} · {title}",short(paper))};
    Some(json!({"kind":"task","id":key(s),"title":label,"date":d[1],"done":&m[1]!=" ",
        "tags":TAG.captures_iter(s).map(|m|m[1].to_owned()).collect::<Vec<_>>(),
        "who":WHO.captures(s).map(|m|m[1].to_owned()),"note":META.replace_all(&plain(rest),"").trim(),
        "section":section,"paper":paper,"line":i+1}))
}
