use super::*;
use serde::{Deserialize,de::{MapAccess,Visitor,Deserializer,Error}};
use serde_json::value::RawValue;
#[derive(Deserialize)]
struct Document<'a>{
    #[serde(borrow,rename="mcpServers")]
    servers:Option<&'a RawValue>,
}

struct Entries(Vec<(String,String)>);
impl<'a> Visitor<'a> for Entries{
    type Value=Self;
    fn expecting(&self,f:&mut std::fmt::Formatter)->std::fmt::Result{f.write_str("MCP map")}
    fn visit_map<M:MapAccess<'a>>(mut self,mut m:M)->Result<Self,M::Error>{
        let mut keys=std::collections::HashSet::new();
        while let Some((name,value))=m.next_entry::<String,&'a RawValue>()?{
            if !keys.insert(name.to_lowercase()){return Err(M::Error::custom("duplicate"))}
            self.0.push((name,value.get().to_owned()));
        }
        Ok(self)
    }
}
pub(super) fn patch(raw:&str,edits:&[Edit],owners:&mut V)->R<String>{
    let doc:Document=serde_json::from_str(raw.trim_start_matches('\u{feff}')).map_err(|_|BAD)?;
    let (mut items,from,to,prefix)=if let Some(map)=doc.servers{
        let source=map.get();
        let from=(source.as_ptr() as usize).checked_sub(raw.as_ptr() as usize).ok_or(BAD)?;
        let entries=serde_json::Deserializer::from_str(source).deserialize_map(Entries(vec![])).map_err(|_|BAD)?;
        (entries.0,from,from+source.len(),"")
    }else{
        let end=raw.rfind('}').ok_or(BAD)?;
        let empty=raw[..end].trim_end().ends_with('{');
        (vec![],end,end,if empty{"\"mcpServers\":"}else{",\"mcpServers\":"})
    };
    for e in edits{
        if let Some(i)=items.iter().position(|(k,_)|k.to_lowercase()==e.name.to_lowercase()){
            let (name,old)=items.remove(i);
            if name!=e.name||e.previous!=Some(digest(old.as_bytes())){return Err(STALE)}
            owners.as_object_mut().ok_or(IO)?.remove(&name);
        }else if e.previous.is_some(){return Err(STALE)}
        if let Some(cfg)=&e.config{
            let value=cfg.to_string();
            owners[&e.name]=json!(digest(value.as_bytes()));
            items.push((e.name.clone(),value));
        }
    }
    let raw_map=items.into_iter().map(|(n,v)|format!("{}:{v}",json!(n))).collect::<Vec<_>>().join(",");
    Ok(format!("{}{prefix}{{{raw_map}}}{}",&raw[..from],&raw[to..]))
}
