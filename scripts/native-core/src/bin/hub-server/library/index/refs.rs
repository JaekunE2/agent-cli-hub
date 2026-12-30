use super::{key,nfc};
use std::collections::HashSet;

#[derive(Hash,Eq,PartialEq,Clone)]
pub struct Link{pub target:String,pub exact:bool,pub section:Option<String>}
fn relative(id:&str,path:&str)->String{
    let dir=id.rsplit_once('/').map_or("",|(d,_)|d);
    let mut stack=vec![];
    for part in dir.split('/').chain(path.split('/')){
        match part{
            ""|"."=>{},
            ".." if stack.last().is_some_and(|&s|s!="..")=>{stack.pop();},
            _=>stack.push(part),
        }
    }
    stack.join("/")
}
pub fn targets(text:&str,id:&str,budget:&mut usize)->Vec<Link>{
    let mut found=HashSet::new();
    let mut refs=Vec::new();
    let pattern=re!(r"\[\[([^\]#|\n]{0,250})(?:#([^\]|\n]*))?(?:\|[^\]\n]*)?\]\]|\[[^\]\n]{0,250}\]\(([^)\n]{1,500})\)");
    for m in pattern.captures_iter(text){
        if *budget==0{break}
        let path=m.get(1);
        let section=m.get(2).map(|s|nfc(s.as_str().trim()));
        let decoded;
        let target=if let Some(name)=path{
            let s=name.as_str().trim();
            if s.is_empty()&&section.is_some(){id}else{s}
        }else{
            let raw=re!(r#"\s+["'][^"']*["']$"#).replace(m[3].trim(),"");
            let s=raw.trim_matches(['<','>']).split(['?','#']).next().unwrap_or("");
            let Ok(value)=percent_encoding::percent_decode_str(s).decode_utf8()else{continue};
            if !value.to_ascii_lowercase().ends_with(".md"){continue}
            decoded=value.into_owned();
            &decoded
        };
        if target.is_empty()||target.starts_with("//")||re!(r"(?i)^[a-z][\w+.-]*:").is_match(target){continue}
        let rel=path.is_none()||target.starts_with("./")||target.starts_with("../");
        let exact=rel||target.contains('/')||path.is_some_and(|m|m.as_str().is_empty());
        let name=if let Some(root)=target.strip_prefix('/'){key(root)}
            else if rel{key(&relative(id,target))}else{key(target)};
        let link=Link{target:name,section,exact};
        if found.insert(link.clone()){refs.push(link);*budget-=1}
    }
    refs
}
