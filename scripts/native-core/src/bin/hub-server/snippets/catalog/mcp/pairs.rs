use super::*;
fn merge(out:&mut V,b:&V,prev:&V,key:&str,keep:&str)->R<()>{
    if b.get(keep).is_none()&&b[key].is_null(){return Ok(())}
    let mut result=json!({});
    if let Some(list)=b.get(keep){
        for k in list.as_array().ok_or(BAD)?{
            let k=k.as_str().ok_or(BAD)?;
            result[k]=prev[key].get(k).ok_or(STALE)?.clone();
        }
    }
    if !b[key].is_null(){
        for (k,v) in b[key].as_object().ok_or(BAD)?{
            let k=k.trim();
            if k.is_empty()||k.contains(['\0','\r','\n','='])||result.get(k).is_some(){return Err(BAD)}
            let val=v.as_str().ok_or(BAD)?;
            if key=="headers"&&val.contains(['\0','\r','\n']){return Err(BAD)}
            result[k]=if b.get(keep).is_none()&&val.contains("••••"){
                prev[key].get(k).ok_or(STALE)?.clone()
            }else{v.clone()};
        }
    }
    clear(out,&[key])?;
    if result!=json!({}){out[key]=result}
    Ok(())
}
fn clear(out:&mut V,keys:&[&str])->R<()>{
    let obj=out.as_object_mut().ok_or(BAD)?;
    for k in keys{obj.remove(*k);}
    Ok(())
}
pub fn stdio(out:&mut V,b:&V,prev:&V)->R<()>{
    let cmd=s(b,"command").trim();
    if cmd.is_empty()||cmd.contains(['\0','\r','\n']){return Err(BAD)}
    clear(out,&["headers","bearer_token","url","httpUrl","serverUrl"])?;
    out["sessionIsolation"]=json!("per-session");
    out["command"]=json!(if cmd==MASK{prev["command"].as_str().ok_or(STALE)?}else{cmd});
    let mut args=vec![];
    if let Some(raw)=b.get("args"){
        for (i,v) in raw.as_array().ok_or(BAD)?.iter().enumerate(){
            let item=v.as_str().ok_or(BAD)?;
            args.push(if item==MASK{prev["args"][i].as_str().ok_or(STALE)?}else{item})
        }
    }
    out["args"]=json!(args);
    merge(out,b,prev,"env","keepEnv")
}
pub fn http(out:&mut V,b:&V,prev:&V,url:&str,iso:bool)->R<()>{
    let url=if url.ends_with(MASK){s(prev,"url")}else{url};
    let u=reqwest::Url::parse(url).map_err(|_|BAD)?;
    if !matches!(u.scheme(),"http"|"https")||!u.username().is_empty()||u.password().is_some()||
        url.chars().any(char::is_whitespace){return Err(BAD)}
    clear(out,&["command","args","env","httpUrl","serverUrl"])?;
    out["url"]=json!(url);
    out["sessionIsolation"]=json!(if iso{"shared-isolated"}else{"shared"});
    if !s(b,"bearer_token").is_empty(){out["bearer_token"]=b["bearer_token"].clone()}
    merge(out,b,prev,"headers","keepHeaders")
}
