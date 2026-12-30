use super::*;
pub fn object(p:impl Into<PathBuf>)->R<(File,V)>{
    let f=File::open(p)?;
    let v=f.read()?.unwrap_or_else(||json!({}));
    if !v.is_object(){return Err(IO)}
    Ok((f,v))
}
pub fn text(p:&Path)->R<Option<String>>{
    if !files::directory(p.parent().ok_or(IO)?).map_err(|_|IO)?{return Ok(None)}
    files::read(p,1048576).map_err(|_|IO)?.map(|bytes|String::from_utf8(bytes).map_err(|_|IO)).transpose()
}
pub fn put(p:&Path,s:&str,old:Option<&str>)->R<()>{
    if s.len()>1048576 || s.contains('\0'){return Err(BAD)}
    files::ensure(p.parent().ok_or(IO)?).map_err(|_|IO)?;
    if let Some(old)=old{
        files::edit(p,s.as_bytes(),old.as_bytes()).map_err(|_|STALE)
    }else{
        files::create(p,s.as_bytes()).map_err(|_|STALE)
    }
}
pub fn names(p:&Path)->R<Vec<String>>{
    if !files::directory(p).map_err(|_|IO)?{return Ok(vec![])}
    let mut list:Vec<_>=fs::read_dir(p).map_err(|_|IO)?.filter_map(Result::ok)
        .filter_map(|e|e.file_name().into_string().ok()).filter(|s|valid(s)).take(4097).collect();
    if list.len()>4096{return Err(IO)}
    list.sort_by_key(|s|s.to_lowercase());
    Ok(list)
}
pub fn s<'a>(b:&'a V,key:&str)->&'a str{b[key].as_str().unwrap_or_default()}
pub fn valid(n:&str)->bool{
    let stem=n.split('.').next().unwrap_or_default().to_ascii_lowercase();
    !n.is_empty() && n==n.trim() && n.chars().count()<=80 &&
        !n.contains("..") && !n.starts_with(['.','-']) && !n.ends_with(['.','-']) &&
        !n.contains(['<','>',':','"','/','\\','|','?','*']) && !n.chars().any(char::is_control) &&
        !matches!(stem.as_str(),"aux"|"prn"|"con"|"nul"|"builtin"|"__proto__"|"prototype"|"constructor") &&
        !matches!(stem.as_bytes(),[b'c',b'o',b'm',b'1'..=b'9']|[b'l',b'p',b't',b'1'..=b'9'])
}
pub fn name(b:&V)->R<&str>{
    let n=s(b,"name").trim();
    valid(n).then_some(n).ok_or(BAD)
}
pub fn rule(n:&str)->bool{
    n.rsplit_once('.').is_some_and(|(_,ext)|matches!(ext.to_ascii_lowercase().as_str(),"md"|"txt"|"rules"))
}
pub fn targets(b:&V,local:bool)->V{
    if !b["targets"].is_array(){return json!(CLIS)}
    let mut out=vec![];
    for n in b["targets"].as_array().into_iter().flatten().filter_map(V::as_str){
        if (CLIS.contains(&n)||local && n=="local")&&!out.contains(&n){out.push(n)}
    }
    json!(out)
}
