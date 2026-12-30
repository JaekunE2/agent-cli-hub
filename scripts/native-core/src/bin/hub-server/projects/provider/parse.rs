use super::*;
pub(super) fn output(data:&[u8])->Option<V>{
    let mut v:V=serde_json::from_slice(data).ok()?;
    if v["is_error"]==true{return None}
    if !v["tasks"].is_array(){
        let key=["structured_output","structuredOutput","response","result"].into_iter().find(|k|!v[*k].is_null())?;
        v=v[key].take()
    }
    if let Some(body)=v.as_str(){
        let body=body.trim();
        let s=body.strip_prefix("```json").or_else(||body.strip_prefix("```"))
            .and_then(|s|s.trim().strip_suffix("```")).unwrap_or(body);
        v=serde_json::from_str(s).ok()?;
    }
    v["tasks"].is_array().then_some(v)
}
