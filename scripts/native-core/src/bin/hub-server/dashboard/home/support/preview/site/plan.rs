use super::*;
fn read_cfg(dir:&Path)->Result<(V,Vec<(String,String)>)>{
    let data=crate::library::files::read(&dir.join(".hub-preview.json"),8192).map_err(|_|BAD)?.unwrap_or_else(||b"{}".to_vec());
    let cfg:V=serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&data)).map_err(|_|BAD)?;
    if cfg.as_object().ok_or(BAD)?.keys().any(|k|k!="env"&&k!="entry"){return Err(BAD)}
    let mut pairs=vec![];
    if let Some(env)=cfg.get("env"){
        for (name,v) in env.as_object().ok_or(BAD)?{
            let key=name.strip_prefix("APP_").ok_or(BAD)?;
            let val=v.as_str().ok_or(BAD)?;
            if key.is_empty()||key.len()>60||!key.bytes().all(|c|c.is_ascii_uppercase()||c.is_ascii_digit()||c==b'_')||
                val.encode_utf16().count()>500||val.contains(['\0','\r','\n']){return Err(BAD)}
            pairs.push((name.clone(),val.to_owned()));
        }
    }
    Ok((cfg,pairs))
}
pub(in super::super) fn env(dir:&Path)->Result<Vec<(String,String)>>{
    Ok(read_cfg(dir)?.1)
}
pub(in super::super) fn load(dir:&Path)->Result<V>{
    let (cfg,_)=read_cfg(dir)?;
    let exists=|name:&str|crate::history::files::plain(&dir.join(name)).is_some_and(|m|m.is_file());
    let entry=if let Some(v)=cfg.get("entry"){
        let s=v.as_str().filter(|s|s.len()<=260).ok_or(BAD)?;
        let re=regex::Regex::new(r"^(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\.(?:html|[cm]?js)$").map_err(|_|IO)?;
        if !re.is_match(s){return Err(BAD)}
        s
    }else{
        ["index.html","app.cjs","app.mjs","app.js"].into_iter().find(|name|exists(name)).unwrap_or("index.html")
    };
    let prepare=exists("package.json")&&exists("package-lock.json")&&!dir.join("node_modules").try_exists().map_err(|_|IO)?;
    Ok(json!({"entry":entry,"dynamic":!entry.ends_with(".html"),"prepare":prepare}))
}
