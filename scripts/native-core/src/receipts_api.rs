use crate::receipts;
use napi_derive::napi;
use serde_json::{json,Value as V};
#[napi]
pub fn update_receipts(raw:String,manual:bool)->napi::Result<String>{
    let invalid=||napi::Error::from_reason("invalid receipt request");
    let input:V=serde_json::from_str(&raw).map_err(|_|invalid())?;
    let old=&input["old"];
    if !old.is_object(){return Err(invalid())}
    let terms=input["terms"].as_array().ok_or_else(invalid)?;
    let now=receipts::ts(&input["now"]);
    if now==0{return Err(invalid())}
    let result=match receipts::apply(old,terms,&input["body"],manual,now){
        Ok((next,event)) if next==*old=>json!({"event":event}),
        Ok((next,event))=>json!({"event":event,"next":next}),
        Err(status)=>json!({"status":status})
    };
    Ok(result.to_string())
}
#[napi]
pub fn receipt_state(raw:String)->napi::Result<String>{
    let data:V=serde_json::from_str(&raw).map_err(|_|napi::Error::from_reason("invalid receipt state"))?;
    let mut terms=data["terms"].clone();
    if let Some(items)=terms.as_array_mut(){
        for t in items.iter_mut().filter(|t|t.is_object()){receipts::decorate(&data["old"],t)}
    }
    Ok(terms.to_string())
}
