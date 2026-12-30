use super::*;
fn clean(raw:&str,token:&str)->String{
    use std::sync::LazyLock;
    static HOST:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r#"(?i)\b[a-z]:[\\/][^\r\n"'<>]*"#).unwrap());
    HOST.replace_all(&crate::redaction::clean(raw,token),"[로컬 경로]").into_owned()
}
pub(super) fn sanitize(data:&mut V,token:&str)->Result<()>{
    for k in ["diff","patch"]{
        if let Some(raw)=data[k].as_str(){data[k]=json!(clean(raw,token))}
    }
    if let Some(label)=data["checkpoint"]["label"].as_str(){data["checkpoint"]["label"]=json!(clean(label,token))}
    for k in ["commits","branches","saves","checkpoints"]{
        if !data[k].is_array(){continue}
        for row in data[k].as_array_mut().unwrap(){
            if !row.is_object(){continue}
            for field in ["author","subject","body","label"]{
                if let Some(raw)=row[field].as_str(){row[field]=json!(clean(raw,token))}
            }
        }
    }
    if !token.is_empty()&&data.to_string().contains(token){return Err(DENIED)}
    Ok(())
}
