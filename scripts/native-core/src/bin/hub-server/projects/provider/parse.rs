use super::*;

// Each command supplies its own root schema. Its caller checks item IDs,
// allowed decisions and task-specific constraints before applying anything.
pub(super) fn output(data:&[u8],schema:&V)->Option<V>{
    let mut v:V=serde_json::from_slice(data).ok()?;
    if v["is_error"]==true{return None}
    let fields=schema["properties"].as_object()?;
    if !fields.keys().any(|k|v.get(k).is_some()){
        let key=["structured_output","structuredOutput","response","result"].into_iter().find(|k|!v[*k].is_null())?;
        v=v[key].take()
    }
    if let Some(body)=v.as_str(){
        let body=body.trim();
        let s=body.strip_prefix("```json").or_else(||body.strip_prefix("```"))
            .and_then(|s|s.trim().strip_suffix("```")).unwrap_or(body);
        v=serde_json::from_str(s).ok()?;
    }
    let obj=v.as_object()?;
    if v["is_error"]==true||schema["additionalProperties"]==false&&obj.keys().any(|k|!fields.contains_key(k)){
        return None
    }
    for key in schema["required"].as_array()?{
        let key=key.as_str()?;
        let value=obj.get(key)?;
        match fields.get(key)?["type"].as_str()?{
            "array" if value.is_array()=>{},
            "string" if value.is_string()=>{},
            _=>return None,
        }
    }
    Some(v)
}

#[test]
fn cli_replies_match_the_requested_root(){
    let schema=json!({"additionalProperties":false,"required":["verdict","reason","checks"],
        "properties":{"verdict":{"type":"string"},"reason":{"type":"string"},"checks":{"type":"array"}}});
    let review=json!({"verdict":"REJECT","reason":"check","checks":[]});
    let decode=|v:V|output(&serde_json::to_vec(&v).unwrap(),&schema);
    assert_eq!(decode(review.clone()),Some(review.clone()));
    for name in ["structured_output","structuredOutput","response","result"]{
        assert_eq!(decode(json!({(name):format!("```json\n{review}\n```")})),Some(review.clone()));
    }
    for invalid in [json!({"tasks":[]}),json!({"is_error":true,"result":review}),
        json!({"verdict":"APPROVE","reason":"yes","checks":null}),json!({"verdict":"APPROVE"}),
        json!({"verdict":"APPROVE","reason":"yes","checks":[],"tasks":[]})]{
        assert!(decode(invalid).is_none())
    }
    for key in ["tasks","resolutions"]{
        let schema=json!({"required":[key],"properties":{(key):{"type":"array"}}});
        let value=json!({(key):[]});
        assert_eq!(output(value.to_string().as_bytes(),&schema),Some(value));
        assert!(output(review.to_string().as_bytes(),&schema).is_none());
    }
}
