use super::*;
mod read;
pub(super) static ID:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}\.[0-9]{3}Z-[a-f0-9-]{36}\.md$").unwrap());

pub(super) fn run(s:&Store,b:&V,token:&str,event:Option<i64>)->Output{
    let save=b["action"]=="save";
    let raw=text(&b["text"]);
    if save&&(raw.trim().is_empty()||raw.encode_utf16().count()>12000){return Err("1~12,000자까지 기록할 수 있습니다.".into())}
    let links=links::load()?;
    let Some(dir)=s.dir(save)?else{
        if b["action"]=="list"{return Ok(json!({"notes":[],"groups":links.groups}))}
        return Err(MISSING.into())
    };
    if !save{return read::run(&dir,b,token,&links)}
    let now=chrono::DateTime::from_timestamp_millis(event.unwrap_or_else(crate::usage::millis))
        .ok_or(BAD)?.to_rfc3339_opts(chrono::SecondsFormat::Millis,true);
    let suffix=if event.is_some(){
        let id=format!("{}\n{raw}",text(&b["sessionId"]));
        let h=digest(id.replace("\r\n","\n").trim().as_bytes());
        format!("{}-{}-{}-{}-{}",&h[..8],&h[8..12],&h[12..16],&h[16..20],&h[20..32])
    }else{uuid()?};
    let id=format!("{}-{suffix}.md",now.replace(':',"-"));
    let source:String=b["source"].as_str().unwrap_or("Hub").chars()
        .filter(|c|c.is_ascii_alphanumeric()||"_:# .-".contains(*c)).take(120).collect();
    let value=clean(&format!("{}# {now} · {source}\n\n{}\n",links.prefix(b,&s.key),raw.trim()),token);
    if value.len()>65536||!ID.is_match(&id){return Err(BAD.into())}
    let path=dir.join(&id);
    if event.is_some(){
        if let Some(bytes)=files::read(&path,65536)?{
            let old=std::str::from_utf8(&bytes).map_err(|_|BAD)?;
            let body=|v:&str|links.parse(v).0.split_once("\n\n").map(|(_,s)|s.to_owned());
            if body(&value)!=body(old){return Err(BAD.into())}
            return Ok(json!({"duplicate":true}))
        }
    }
    files::create(&path,value.as_bytes())?;
    recall::changed(&dir,&id,Some(&value));
    Ok(json!({"id":id}))
}
