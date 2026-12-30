use super::*;
mod walk;
mod context;
pub(crate) use context::{project,recall};
pub fn mtime(m:&fs::Metadata)->u64{
    m.modified().ok().and_then(|d|d.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0,|d|d.as_millis() as u64)
}
use config::Config;
#[derive(Default)]
pub struct Scan{
    pub pages:Vec<Value>, pub bytes:usize,pub skipped:usize,pub index:Option<String>,entries:usize,project:bool,recall:bool
}
pub const LIMIT:usize=16*1024*1024;
pub fn collect(root:&Path,token:&str)->Result<Scan,String>{
    let mut scan=Scan::default();
    scan.walk(root,root,0,token)?;
    Ok(scan)
}
pub fn list(c:&Config,b:&Value,local:bool,token:&str)->Output{
    let custom=c.external||c.raw.get("parent").is_some();
    let mut out=json!({"binding":c.binding,"external":c.external,"recall":c.raw["recall"]==true,
        "defaultAgent":text(&c.raw["defaultAgent"]),"defaultIncludeRequests":c.raw["defaultIncludeRequests"]==true,
        "local":local,"custom":custom,"available":false,"pages":[]});
    if local{out["root"]=json!(c.root)}
    let exists=files::directory(&c.data)?&&files::directory(&c.root).unwrap_or(false);
    if c.external{
        if let Ok(Value::Object(v))=external::list(&c.root,token){
            out.as_object_mut().unwrap().extend(v);
            out["available"]=json!(true)
        }
        return Ok(out)
    }
    let mut scan=if exists{collect(&c.root,token)?}else{Scan::default()};
    let sc=if exists{files::read(&c.root.join("SCHEMA.md"),65536).ok().flatten()}else{None};
    let s=sc.as_deref().and_then(|v|std::str::from_utf8(v).ok()).unwrap_or(index::SCHEMA);
    out["schema"]=json!(clean(s,token).chars().take(800).collect::<String>());
    out["obsidian"]=json!(exists&&custom&&files::directory(&c.root.with_file_name(".obsidian")).unwrap_or(false));
    out["available"]=json!(exists);
    let now=crate::usage::millis();
    let stamps:Vec<_>=scan.pages.iter().map(|p|{
        let time=p["mtime"].as_i64().unwrap_or(0);
        let rev=p["revision"].as_str().map(str::to_owned).unwrap_or_else(||digest(text(&p["text"]).as_bytes()));
        (&p["id"],rev,time,now-time>15552000000)
    }).collect();
    let version=digest(&serde_json::to_vec(&(&c.binding,stamps,&scan.index,scan.skipped)).map_err(|_|BAD)?);
    out["version"]=json!(version);
    if b["since"]==version{
        out["unchanged"]=json!(true);
        out.as_object_mut().unwrap().remove("pages");
        return Ok(out)
    }
    let graph=links::inspect(&mut scan.pages,scan.index.as_deref());
    out.as_object_mut().unwrap().extend(graph.as_object().ok_or(BAD)?.clone());
    sources::inspect(&mut scan.pages);
    out["pages"]=Value::Array(scan.pages);
    out["skipped"]=json!(scan.skipped);
    out["limits"]=json!({"pages":2000,"bytes":LIMIT,"index":2097152,"entries":10000});
    Ok(out)
}
