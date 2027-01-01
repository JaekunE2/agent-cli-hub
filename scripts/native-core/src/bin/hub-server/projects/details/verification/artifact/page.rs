use super::*;
pub(crate) struct Runs(Vec<V>);
impl Runs{
    pub(crate) fn load(sid:&str)->Self{
        let mut records=versions::history_for(sid);
        if !records.is_empty(){
            let list=artifacts::trace(sid).unwrap_or_default();
            versions::bind(sid,&mut records,rows(&list["items"]));
        }
        Self(records)
    }
    pub(crate) fn revision(&self)->Vec<(&str,bool)>{
        self.0.iter().map(|r|(text(&r["id"]),r["current"]==true)).collect()
    }
    pub(crate) fn attach(&self,sid:&str,doc:&mut V,remote:bool){
        let base=doc["base"].as_u64().unwrap_or_default();
        let list=self.0.iter().filter_map(|r|{
            let i=r["at"].as_u64()?.checked_sub(base)?;
            let m=rows(&doc["messages"]).get(i as usize)?;
            if m["role"]!="assistant"||m["ts"]!=r["stamp"]{return None}
            let mut item=evidence::parse(r)?;
            for key in ["id","group","createdAt","previousId","sid","stamp","at","kind","version","current","contentSha256","evidenceTier","failureOrigin"]{
                if let Some(v)=r.get(key){item[key]=v.clone()}
            }
            if !remote&&r["generationRunId"].is_string(){item["generationRunId"]=r["generationRunId"].clone()}
            if evidence::thumbnail(&r["thumbnail"]){item["thumbnail"]=r["thumbnail"].clone()}
            let path=r["path"].as_str()?;
            item["path"]=if remote{json!(artifacts::remote::alias(sid,path))}else{json!(path)};
            Some(item)
        }).collect();
        doc["verificationRuns"]=V::Array(list);
    }
}
