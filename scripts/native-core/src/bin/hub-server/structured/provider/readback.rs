use super::*;
use std::{fs::File,io::{Read,Seek,Write}};
use std::collections::HashMap;

const LIMIT:usize=24_000;
const PREVIEW:usize=2_000;
pub(super) const TOOL:&str="read_tool_output";

pub(super) fn schema()->V{
    json!({"type":"function","function":{"name":TOOL,
        "description":"Read up to 2000 characters of a previous tool result by its temporary path and zero-based character offset. Only available in this turn.",
        "parameters":{"type":"object","additionalProperties":false,"required":["path","offset"],
        "properties":{"path":{"type":"string"},"offset":{"type":"integer","minimum":0}}}}})
}

// Only this turn owns these handles. A model never supplies a filesystem path.
#[derive(Default)]
pub(super) struct Store{
    files:HashMap<String,File>,
    pub failed:usize,
}
impl Store{
    pub fn count(&self)->usize{self.files.len()}
    pub fn prune(&mut self,raw:String,token:&str,allowed:bool)->String{
        if raw.chars().nth(LIMIT).is_none(){return raw}
        let clean=crate::redaction::clean(&raw,token);
        self.save(&clean,allowed.then(tempfile::tempfile).and_then(|f|f.ok()))
    }
    fn save(&mut self,raw:&str,file:Option<File>)->String{
        let preview=raw.chars().take(PREVIEW).collect::<String>();
        let mut out=json!({"preview":preview,"chars":raw.chars().count(),"truncated":true});
        if let (Some(file),Ok(id))=(file.and_then(|mut f|f.write_all(raw.as_bytes()).ok().map(|_|f)),uuid()){
            let path=format!("hub-readback://spill-{id}.txt");
            out["path"]=json!(path);
            out["tool"]=json!(TOOL);
            self.files.insert(path,file);
        }else{
            self.failed+=1;
            out["error"]=json!("Temporary output unavailable. Narrow the query.");
        }
        out.to_string()
    }
    pub fn read(&mut self,args:&str)->Option<String>{
        let v:V=serde_json::from_str(args).ok()?;
        if v.as_object()?.len()!=2{return None}
        let offset=usize::try_from(v["offset"].as_u64()?).ok()?;
        let file=self.files.get_mut(v["path"].as_str()?)?;
        file.rewind().ok()?;
        let mut raw=String::new();
        file.read_to_string(&mut raw).ok()?;
        let mut slice=raw.chars().skip(offset);
        let content=slice.by_ref().take(PREVIEW).collect::<String>();
        Some(json!({"content":content,"truncated":slice.next().is_some()}).to_string())
    }
}
#[cfg(test)] mod tests;
