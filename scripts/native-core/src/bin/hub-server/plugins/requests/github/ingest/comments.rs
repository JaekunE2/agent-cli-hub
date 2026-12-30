use super::*;

pub(super) fn state(it:&mut V,v:&V)->Result<Option<V>>{
    let new=text(&v["state"]);
    let old=it["gh"]["state"].as_str().unwrap_or("open");
    if new==old||!matches!(new,"open"|"closed"){return Ok(None)}
    it["gh"]["state"]=json!(new);
    let done=matches!(text(&it["status"]),"done"|"dropped");
    let (status,note)=match (new,done){
        ("open",true)=>("open","GitHub에서 다시 열림"),
        ("closed",false)=>(if v["state_reason"]=="not_planned"{"dropped"}else{"done"},"GitHub에서 닫힘"),
        _=>return Ok(None)
    };
    record::update(it,&json!({"by":"github","status":status,"note":note}))?;
    Ok(Some(it["id"].clone()))
}

pub(in crate::plugins::requests::github) fn note(db:&mut V,opt:&V,c:&V)->Result<Option<V>>{
    let prefix=format!("https://api.github.com/repos/{}/issues/",text(&opt["repo"])).to_ascii_lowercase();
    let Some(n)=text(&c["issue_url"]).to_ascii_lowercase().strip_prefix(&prefix)
        .and_then(|s|s.parse::<u64>().ok())else{return Ok(None)};
    let note=clean(&c["body"],4000);
    if note.is_empty()||text(&c["body"]).contains(MARK)||!allowed(opt,c){return Ok(None)}
    let Some(it)=find(db,opt,n)else{return Ok(None)};
    let id=c["id"].as_u64().ok_or(ERROR)?;
    if it["gh"]["seen"].is_null(){it["gh"]["seen"]=json!([])}
    let seen=it["gh"]["seen"].as_array_mut().ok_or(IO)?;
    if seen.iter().any(|v|v==&id){return Ok(None)}
    seen.push(json!(id));
    if seen.len()>50{seen.drain(..seen.len()-50);}
    let by=format!("@{} (GitHub)",clean(&c["user"]["login"],60));
    record::update(it,&json!({"by":by,"note":note}))?;
    Ok(Some(it["id"].clone()))
}
