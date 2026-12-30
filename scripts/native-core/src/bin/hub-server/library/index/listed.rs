use super::{V,json,names::{Names,MANY},signals};
use std::collections::HashSet;
pub fn mark(pages:&mut [V],names:&Names,index:Option<&str>)->V{
    let mut known=HashSet::new();
    let mut missing=vec![];
    let mut absent=HashSet::new();
    let mut budget=100_000;
    let mut valid=true;
    if let Some(text)=index{
        for link in signals::scan(text,"index.md",&mut budget).refs{
            let id=&link.target;
            let hit=if link.exact{names.paths.get(id)}else{names.files.get(id)};
            if !link.exact&&hit.is_none_or(|&i|i==MANY){valid=false;break}
            if let Some(&i)=hit{
                if i!=MANY{known.insert(i);}
            }else if re!(r"^(concepts|entities|comparisons|queries|raw)/[^/]+$").is_match(id){
                if absent.insert(id.clone()){missing.push(link.target)}
            }
        }
    }
    let indexed=valid&&budget>0&&(!known.is_empty()||!missing.is_empty());
    if !indexed{missing.clear()}
    for (i,p) in pages.iter_mut().enumerate(){
        p["unlisted"]=json!(indexed.then(||!known.contains(&i)));
    }
    json!({"indexed":indexed,"indexMissing":indexed.then_some(missing.len()),"missing":missing})
}
