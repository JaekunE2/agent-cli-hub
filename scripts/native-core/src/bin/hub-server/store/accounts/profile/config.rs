use serde_json::Value as V;
fn digest(v:&V)->Option<&str>{
    let h=v.as_str()?;
    let rest=h.strip_prefix("sha256:")?;
    (rest.len()==64&&rest.bytes().all(|c|c.is_ascii_digit()||matches!(c,b'a'..=b'f'))).then_some(h)
}
fn decision<'a>(state:&'a V,key:&str)->Option<(&'a str,Option<bool>,&'a str)>{
    let row=state["hooks"]["state"].get(key)?;
    if row.as_object()?.keys().any(|k|!matches!(k.as_str(),"trusted_hash"|"enabled"|"trusted_content_hash")){
        return None
    }
    let enabled=match row.get("enabled"){None=>None,Some(v)=>Some(v.as_bool()?)};
    Some((digest(&row["trusted_hash"])?,enabled,digest(&row["trusted_content_hash"])?))
}
pub(super) fn merge(main:&str,old:&str)->String{
    if old.is_empty()||main==old||[main,old].iter().any(|s|s.contains("\"\"\"")||s.contains("'''")){
        return main.into()
    }
    let (Ok(shared),Ok(prior))=(toml::from_str::<V>(main),toml::from_str::<V>(old))else{return main.into()};
    let mut out=String::with_capacity(main.len());
    let mut key=None;
    for line in main.split_inclusive('\n'){
        let trim=line.trim();
        if trim.starts_with('['){
            key=trim.strip_prefix("[hooks.state.\"").and_then(|s|s.strip_suffix("\"]"))
                .filter(|s|s.contains('@')&&s.contains(':')&&s.bytes().all(|c|c.is_ascii_alphanumeric()||b"_.@:/-".contains(&c)));
        }
        if let Some((active,past))=key.and_then(|s|decision(&shared,s).zip(decision(&prior,s))){
            if active.0==past.0&&active.1==past.1&&trim==format!("trusted_content_hash = \"{}\"",active.2){
                out.push_str(&line.replacen(active.2,past.2,1));
                continue
            }
        }
        out.push_str(line)
    }
    out
}
