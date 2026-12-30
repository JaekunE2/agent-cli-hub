use std::collections::HashMap;
use super::{nfc,refs};
pub struct Signals{
    pub refs:Vec<refs::Link>,pub headings:HashMap<String,usize>,
    pub cited:bool,pub source:bool,
}
fn inline(line:&str)->String{
    let mut out=String::new();
    let mut rest=line;
    while let Some(i)=rest.find('`'){
        out.push_str(&rest[..i]);
        rest=&rest[i..];
        let size=rest.bytes().take_while(|&b|b==b'`').count();
        let (mark,tail)=rest.split_at(size);
        if let Some((_,after))=tail.split_once(mark){
            out.push(' ');
            rest=after;
        }else{break}
    }
    out.push_str(rest);
    re!(r"<[^<>]+>|\\\[\[|!\[\[").replace_all(&out," ").into_owned()
}
pub fn scan(text:&str,id:&str,budget:&mut usize)->Signals{
    let mut body=String::new();
    let mut headings=HashMap::new();
    let mut block="";
    let norm=nfc(text);
    for line in norm.lines(){
        let fence=re!(r"^ {0,3}(`{3,}|~{3,})(.*)$").captures(line);
        if !block.is_empty(){
            if fence.is_some_and(|m|m[1].starts_with(block)&&m[2].trim().is_empty()){block=""}
            continue
        }
        if let Some(m)=fence{block=m.get(1).unwrap().as_str();continue}
        if line.starts_with("    ")||line.starts_with('\t'){continue}
        if *budget>0{
            if let Some(m)=re!(r"^#{1,6}[ \t]+(.+)").captures(line){
                let title=m[1].trim();
                if !title.is_empty(){
                    let count=headings.entry(title.to_owned()).or_default();
                    if *count==0{*budget-=1}
                    *count+=1;
                }
            }
        }
        body.push_str(&inline(line));
        body.push('\n');
    }
    let cited=re!(r"\^\[\s*[^\s\[\]][^\[\]\n]*\]").is_match(&body);
    let source=re!(r"(?im)^(?:#+[ \t]*)?(?:sources?|출처)[ \t]*:[ \t]*(?:\n[ \t]*-[ \t]+)?([^\n]*)")
        .captures(&body).is_some_and(|m|!re!(r"(?i)^(?:\[\s*\]|null|~)?$").is_match(m[1].trim()));
    Signals{refs:refs::targets(&body,id,budget),headings,cited,source}
}
