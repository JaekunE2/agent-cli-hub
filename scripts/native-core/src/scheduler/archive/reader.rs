use std::{path::{Path,PathBuf},fs};
use serde_json::{Value as V,json};
use crate::schedule::{storage::digest,iso};
#[path="file.rs"] pub(crate) mod file;
#[path="name.rs"] mod name;
#[path="policy.rs"] mod policy;
#[path="existing.rs"] mod existing;
#[path="resolve.rs"] mod resolve;
#[path="live.rs"] mod live;
#[path="capture.rs"] mod capture;
#[path="retention.rs"] mod retention;
#[path="record.rs"] mod record;
pub(crate) use record::record;
pub use live::Output;
const MAX:u64=8*1048576;
const LIFE:i64=30*86400000;
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
pub fn retention()->V{json!({"days":LIFE/86400000,"fileMiB":MAX/1048576,"totalMiB":128,"files":500})}
pub fn lookup(apps:&V,run:&V,history:&V)->Option<V>{
    let id=run["targetSnapshot"]["appId"].as_str()?;
    let app=apps["apps"].as_array()?.iter().find(|a|a["id"]==id)?;
    let old=history[id].as_array().and_then(|rows|rows.iter().find(|r|r["runId"]==run["id"])).unwrap_or(&V::Null);
    resolve::lookup(Path::new("data/schedule-results"),app,run,old,crate::usage::millis())
}
pub fn verified(apps:&V,run:&V,history:&V)->Option<(Output,String)>{
    let result=lookup(apps,run,history)?;
    if result["status"]=="live"{return live::load(&result["ref"])}
    let path=Path::new(result["file"].as_str()?);
    let bytes=file::read(path,&run["appOutput"],false)?;
    if digest(&bytes)!=run["appOutput"]["archive"]["digest"]{return None}
    Some((Output::Archive(bytes),path.extension()?.to_str()?.to_owned()))
}
