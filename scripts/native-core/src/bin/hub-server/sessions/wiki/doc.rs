use super::*;
use std::path::PathBuf;

pub(super) struct Doc{pub v:V,pub dir:Option<PathBuf>}
impl Doc{
    pub fn new(mut v:V,id:&str,dir:Option<PathBuf>)->Result<Self>{
        if v["id"]!=id{return Err(IO)}
        if v["note"].is_null(){v["note"]=json!("")}
        if !v["note"].is_string(){return Err(IO)}
        if v["noteAt"].is_null(){v["noteAt"]=json!(0)}
        if v["noteFormat"].is_null(){v["noteFormat"]=json!("markdown")}
        let mut ids=HashSet::new();
        ids.insert("home".to_owned());
        for k in LISTS{
            if v[k].is_null(){v[k]=json!([])}
            for p in v[k].as_array().ok_or(IO)?{
                let name=text(&p["id"]);
                if !ident(name)||!p["title"].is_string()||!p["updatedAt"].is_u64()||
                    k!="wikiVersions"&&!ids.insert(name.to_owned())||
                    !(p["body"].is_string()||dir.is_some()&&blocks::valid(text(&p["blob"]))){return Err(IO)}
            }
        }
        Ok(Self{v,dir})
    }
    pub fn home(&self)->V{
        json!({"id":"home","title":"시작 문서","format":self.v["noteFormat"],
            "body":self.v["note"],"updatedAt":self.v["noteAt"]})
    }
    pub fn rows(&self,k:&str)->&[V]{list(&self.v[k])}
    pub fn rows_mut(&mut self,k:&str)->&mut Vec<V>{self.v[k].as_array_mut().unwrap()}
    pub fn get(&self,id:&str)->Option<&V>{self.rows("wiki").iter().find(|p|p["id"]==id)}
    pub fn title_used(&self,title:&str,id:&str)->bool{
        title=="시작 문서"||self.rows("wiki").iter().any(|p|p["id"]!=id&&text(&p["title"]).to_lowercase()==title.to_lowercase())
    }
    pub fn content(&self,page:&V)->Result<String>{
        if let Some(s)=page["body"].as_str(){return Ok(s.to_owned())}
        blocks::load(self.dir.as_ref().ok_or(IO)?,text(&page["blob"]))
    }
    pub fn full(&self,page:&V)->Result<V>{
        let mut out=page.clone();
        for k in ["blob","links","terms"]{out.as_object_mut().ok_or(IO)?.remove(k);}
        if !out["body"].is_string(){out["body"]=V::String(self.content(page)?)}
        Ok(out)
    }
}
