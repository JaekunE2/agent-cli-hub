use super::*;

pub(super) fn source(v:&V)->String{
    let names=["claude","codex","agy","local"];
    let origins=names.into_iter().filter(|id|v["source"]==*id||
        v["sources"].as_array().is_some_and(|list|list.iter().any(|i|i==*id))).collect::<Vec<_>>();
    if origins.is_empty(){"vault".into()}else{origins.join(", ")}
}

pub(super) fn describe(v:&V,md:Option<&str>,extra:&str,token:&str)->V{
    let mut row=json!({"source":source(v),"enabled":v["enabled"]!=false,"targets":targets(v,true)});
    let data=if let Some(body)=md{
        row["requiredMcps"]=V::Array(v["requiredMcps"].as_array().into_iter().flatten()
            .filter_map(V::as_str).map(|n|V::String(crate::redaction::clean(n,token))).collect());
        json!([digest(body.as_bytes()),extra])
    }else{
        let cfg=mcp::public("",v,token);
        row["transport"]=cfg["transport"].clone();
        row["isolation"]=cfg["sessionIsolation"].clone();
        row["auth"]=cfg["hasBearerToken"].clone();
        row["autoEnable"]=cfg["autoEnable"].clone();
        row["lazy"]=cfg["lazy"].clone();
        for key in ["env","headers"]{row[key]=json!(v[key].as_object().map_or(0,|m|m.len()))}
        mcp::endpoint(v)
    };
    let hash=digest(json!([row,data]).to_string().as_bytes());
    row["version"]=json!(&hash[..16]);
    row
}
