use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD};
use sha2::{Digest,Sha256};
use serde_json::{Value as V,json};
use std::collections::{HashMap,VecDeque};
type Keys=Vec<Vec<String>>;
struct Snapshot{revision:String,scope:String,fields:Vec<String>,keys:Keys}
#[derive(Default)]
pub struct Cache(VecDeque<Snapshot>);
pub fn hash(raw:&[u8])->String{
    URL_SAFE_NO_PAD.encode(Sha256::digest(raw))[..22].to_owned()
}
impl Cache{
    pub fn compare(&mut self,scope:String,fields:Vec<String>,keys:Keys,previous:&str)->Option<V>{
        if previous.is_empty()||scope.len()>8192||fields.len()!=keys.len()||fields.len()>8||
            fields.iter().any(|f|f.len()>64)||keys.iter().any(|rows|rows.len()>2000){return None}
        let mut stamps=json!({});
        for (field,rows) in fields.iter().zip(&keys){stamps[field]=json!(rows)}
        let revision=hash(&serde_json::to_vec(&(&scope,stamps)).ok()?);
        let scope=hash(scope.as_bytes());
        let mut out=json!({"rowRevision":revision});
        if let Some(base)=self.0.iter().find(|s|s.revision==previous&&s.scope==scope&&s.fields==fields){
            out["rowBase"]=json!(previous);
            let mut refs=Vec::new();
            for (prior,next) in base.keys.iter().zip(&keys){
                let index:HashMap<_,_>=prior.iter().enumerate().map(|(i,h)|(h,i)).collect();
                refs.push(next.iter().map(|h|index.get(h).copied()).collect::<Vec<_>>());
            }
            out["indices"]=json!(refs);
        }
        self.0.retain(|s|s.revision!=revision);
        self.0.push_back(Snapshot{revision,scope,fields,keys});
        if self.0.len()>48{self.0.pop_front();}
        Some(out)
    }
}
