use super::*;
use std::collections::HashMap;
pub fn inspect(pages:&mut [Value]){
    let mut raw=HashMap::new();
    for (i,p) in pages.iter_mut().enumerate(){
        let id=text(&p["id"]);
        if !id.starts_with("raw/"){continue}
        raw.insert(digest(id.as_bytes()),i);
        p["sourceHash"]=json!(digest(text(&p["text"]).as_bytes()));
    }
    let mut stale=vec![];
    for (i,p) in pages.iter().enumerate(){
        if !matches!(text(&p["id"]).split('/').next(),Some("concepts"|"entities"|"comparisons")){continue}
        for line in text(&p["text"]).lines(){
            let Some((key,hash))=line.strip_prefix("<!-- wiki-source:").and_then(|s|s.strip_suffix(" -->"))
                .and_then(|s|s.split_once(':'))else{continue};
            if key.len()!=64||hash.len()!=64||!key.bytes().chain(hash.bytes()).all(|b|b.is_ascii_hexdigit()){continue}
            let source=raw.get(key).copied();
            if source.is_none_or(|n|pages[n]["sourceHash"]!=hash){stale.push((i,source))}
        }
    }
    for (i,source) in stale{
        let id=source.map_or_else(||json!("삭제된 원문"),|n|{
            pages[n]["needsLearning"]=json!(true);
            pages[n]["id"].clone()
        });
        if pages[i]["changedSources"].is_null(){pages[i]["changedSources"]=json!([])}
        if let Some(v)=pages[i]["changedSources"].as_array_mut(){v.push(id)}
    }
}
