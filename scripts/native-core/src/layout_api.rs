use crate::layout;
use serde_json::Value;
use napi_derive::napi;
#[napi]
pub fn layout_clean(raw:String)->String{
    layout::clean(&serde_json::from_str(&raw).unwrap_or_default()).to_string()
}
#[napi]
pub fn layout_seed(dir:String)->String{
    let file=std::path::Path::new(&dir).join("data/ui-prefs.json");
    let prefs=std::fs::read(file).ok().and_then(|bytes|serde_json::from_slice::<Value>(&bytes).ok());
    prefs.as_ref().map(layout::seed).unwrap_or_default()
}
#[napi]
pub fn layout_merge(raw:String,patch:String)->napi::Result<String>{
    let parse=|s:&str|serde_json::from_str::<Value>(s).map_err(|_|napi::Error::from_reason("invalid preferences"));
    let old=parse(&raw)?;
    if !old.is_object(){return Err(napi::Error::from_reason("invalid preference object"))}
    let next=crate::prefs::merge(&old,&parse(&patch)?,crate::usage::millis());
    Ok(if old==next{String::new()}else{next.to_string()})
}
