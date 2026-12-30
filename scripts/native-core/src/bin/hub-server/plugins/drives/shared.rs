use super::*;
pub(in crate::plugins) fn endpoint(key:&str,method:Method,op:&str,path:&str)->Result<reqwest::RequestBuilder>{
    if !matches!(op,"list"|"file"){return Err(BAD)}
    let rel=input::path(path,op=="list")?;
    Ok(by_id(key)?.request(method,op)?.query(&[("path",rel)]))
}
