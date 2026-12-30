use super::{json,V,key,signals::Signals};
use std::collections::HashMap;
pub const MANY:usize=usize::MAX;
type Table=HashMap<String,usize>;
#[derive(Default)]
pub struct Names{pub paths:Table,pub files:Table,pub names:Table,pub titles:Table}
fn add(t:&mut Table,k:String,i:usize){
    if !k.is_empty(){t.entry(k).and_modify(|j|if *j!=i{*j=MANY}).or_insert(i);}
}
impl Names{
    pub fn register(&mut self,i:usize,p:&mut V,sig:&Signals){
        let id=p["id"].as_str().unwrap_or("");
        let file=id.rsplit('/').next().unwrap_or(id);
        add(&mut self.paths,key(id),i);
        add(&mut self.files,key(file),i);
        add(&mut self.names,key(file),i);
        let text=p["text"].as_str().unwrap_or("");
        let meta=&p["meta"];
        let mut title=meta["title"][0].as_str();
        let mut source=sig.cited;
        if meta.is_object(){
            for a in meta["aliases"].as_array().into_iter().flatten().filter_map(V::as_str){
                add(&mut self.names,key(a),i);
            }
            source|=["source","sources"].iter().any(|k|meta[*k].as_array().is_some_and(|v|!v.is_empty()));
        }else{
            let fm=text.strip_prefix("---\n").and_then(|v|v.split_once("\n---")).map_or("",|(f,_)|f);
            title=re!(r"(?im)^title:[ \t]*(.+)$").captures(fm)
                .or_else(||re!(r"(?m)^# (.+)$").captures(text)).and_then(|m|m.get(1)).map(|m|m.as_str());
            if let Some(m)=re!(r"(?im)^alias(?:es)?:[ \t]*(.*(?:\n[ \t]*- .*)*)").captures(fm){
                for a in m[1].split([',','\n']){
                    add(&mut self.names,key(&a.trim().trim_start_matches('-').replace(['[',']','\'','"'],"")),i)
                }
            }
            source|=sig.source||p["hub"]==true;
        }
        let title:String=title.unwrap_or(file.strip_suffix(".md").unwrap_or(file))
            .trim().trim_matches(['\'','"']).chars().take(140).collect();
        add(&mut self.titles,key(&title),i);
        p["title"]=json!(title);
        p["noSource"]=json!(!source);
    }
}
