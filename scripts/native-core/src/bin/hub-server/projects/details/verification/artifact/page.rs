use super::*;
use std::sync::Arc;
pub(crate) struct Runs(Arc<V>);
impl Runs{
    pub(crate) fn load()->Self{
        Self(policy::load(history::FILE).unwrap_or_default())
    }
    fn items<'a>(&'a self,sid:&'a str)->impl Iterator<Item=&'a V>{
        rows(&self.0).iter().filter(move|r|r["sid"]==sid&&matches!(text(&r["kind"]),"data"|"html"|"image"))
    }
    pub(crate) fn revision<'a>(&'a self,sid:&'a str)->Vec<&'a str>{
        self.items(sid).filter_map(|r|r["id"].as_str()).collect()
    }
    pub(crate) fn attach(&self,sid:&str,doc:&mut V,remote:bool){
        let base=doc["base"].as_u64().unwrap_or_default();
        let list=self.items(sid).filter_map(|r|{
            let i=r["at"].as_u64()?.checked_sub(base)?;
            let m=rows(&doc["messages"]).get(i as usize)?;
            if m["role"]!="assistant"||m["ts"]!=r["stamp"]{return None}
            let mut item=evidence::parse(r)?;
            for key in ["id","group","createdAt","previousId","sid","stamp","at","kind","version"]{
                if let Some(v)=r.get(key){item[key]=v.clone()}
            }
            if evidence::thumbnail(&r["thumbnail"]){item["thumbnail"]=r["thumbnail"].clone()}
            let path=r["path"].as_str()?;
            item["path"]=if remote{json!(artifacts::remote::alias(sid,path))}else{json!(path)};
            Some(item)
        }).collect();
        doc["verificationRuns"]=V::Array(list);
    }
}
