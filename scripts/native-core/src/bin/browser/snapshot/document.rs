use super::*;
use std::collections::{HashMap,HashSet};
pub struct Doc<'a>{
    n:&'a V,strings:&'a V,
    shown:HashSet<usize>,values:HashMap<usize,&'a V>,pub count:usize,
}
fn list(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
impl<'a> Doc<'a>{
    pub fn read(data:&'a V)->Result<Self>{
        let d=&data["documents"][0];
        let n=&d["nodes"];
        let mut doc=Self{n,strings:&data["strings"],shown:HashSet::new(),values:HashMap::new(),
            count:list(&n["nodeName"]).len()};
        if doc.count==0||doc.count>80000{return Err(ERROR)}
        let layout=&d["layout"];
        for (i,v) in list(&layout["nodeIndex"]).iter().enumerate(){
            let rect=&layout["bounds"][i];
            if rect[2].as_f64().unwrap_or_default()>0.&&rect[3].as_f64().unwrap_or_default()>0.&&
                doc.string(&layout["styles"][i][0])!="hidden"{
                if let Some(k)=v.as_u64(){doc.shown.insert(k as usize);}
            }
        }
        for field in ["inputValue","textValue"]{
            let names=&n[field];
            for (k,v) in list(&names["index"]).iter().zip(list(&names["value"])){
                if let Some(k)=k.as_u64(){doc.values.insert(k as usize,v);}
            }
        }
        Ok(doc)
    }
    fn string(&self,v:&V)->&str{
        v.as_u64().and_then(|i|self.strings.get(i as usize)).and_then(V::as_str).unwrap_or("")
    }
    pub fn id(&self,k:usize)->i64{self.n["backendNodeId"][k].as_i64().unwrap_or(0)}
    pub fn parent(&self,k:usize)->usize{self.n["parentIndex"][k].as_u64().map_or(0,|n|n as usize)}
    pub fn tag(&self,k:usize)->&str{self.string(&self.n["nodeName"][k])}
    pub fn text(&self,k:usize)->&str{self.string(&self.n["nodeValue"][k])}
    pub fn value(&self,k:usize)->&str{self.values.get(&k).map_or("",|v|self.string(v))}
    pub fn visible(&self,k:usize)->bool{self.shown.contains(&k)}
    pub fn attr(&self,k:usize,key:&str)->Option<&str>{
        list(&self.n["attributes"][k]).chunks_exact(2).find(|a|self.string(&a[0])==key).map(|a|self.string(&a[1]))
    }
}
