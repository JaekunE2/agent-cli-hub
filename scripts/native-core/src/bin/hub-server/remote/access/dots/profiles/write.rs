use super::*;
pub(in super::super) fn change(b:&V)->Result<V>{
    let _g=WRITE.lock().map_err(|_|IO)?;
    let f=file(STORE)?;
    let mut d=saved(&f)?;
    let action=text(&b["action"]);
    let label=text(&b["label"]).trim();
    let slug=label.bytes().filter(|c|c.is_ascii_alphanumeric()||b"_-".contains(c))
        .take(20).map(|v|v.to_ascii_lowercase()as char).collect::<String>();
    let slug=if slug.is_empty(){format!("acc-{}",now())}else{slug};
    let id=b["id"].as_str().unwrap_or(&slug);
    let mut v=json!({"ok":true});
    if id.is_empty()||id.len()>128||id.contains(char::is_control){return Err(INVALID)}
    if action=="delete"{
        d["profiles"].as_array_mut().ok_or(IO)?.retain(|a|a["id"]!=id);
        if d["defaultProfileId"]==id{d["defaultProfileId"]="".into()}
    }else{
        let mut p=if action=="set-default"{
            let p=accounts()?.into_iter().find(|a|a["id"]==id).ok_or(INVALID)?;
            if b["codexHome"].is_string()&&p["codexHome"]!=b["codexHome"]{return Err(CHANGED)}
            json!({"id":id,"label":p["label"],"codexHome":p["codexHome"],"mcpName":p["mcpName"],"defaultDotId":p["defaultDotId"]})
        }else{
            if !matches!(action,""|"upsert")||label.is_empty()||label.contains(char::is_control)||!code(id){return Err(INVALID)}
            let name=b["mcpName"].as_str().map(str::to_owned).unwrap_or_else(||format!("dot-{slug}"));
            if !mcp_name(&name){return Err(INVALID)}
            let home=if let Some(s)=b["codexHome"].as_str(){checked(s)?}else{user()?.join(format!(".codex-{slug}"))};
            json!({"id":id,"label":label.chars().take(40).collect::<String>(),"codexHome":home,"mcpName":name,"defaultDotId":""})
        };
        if let Some(s)=b["defaultDotId"].as_str(){
            if !s.is_empty()&&!dot_id(s){return Err(INVALID)}
            p["defaultDotId"]=s.into()
        }
        let a=d["profiles"].as_array_mut().ok_or(IO)?;
        a.retain(|x|x["id"]!=id);
        if a.len()>=128||a.iter().any(|a|text(&a["codexHome"]).eq_ignore_ascii_case(text(&p["codexHome"]))){return Err(INVALID)}
        a.push(p.clone());
        v["profile"]=p;
        if b["setDefault"]==true||action=="set-default"{d["defaultProfileId"]=id.into()}
    }
    f.save(&d)?;
    v["defaultProfileId"]=d["defaultProfileId"].clone();
    v["status"]=status()?;
    Ok(v)
}
