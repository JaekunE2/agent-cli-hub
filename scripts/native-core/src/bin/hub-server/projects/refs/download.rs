use super::*;
fn mime(path:&Path)->&'static str{
    let ext=path.extension().and_then(|s|s.to_str()).unwrap_or_default().to_ascii_lowercase();
    match &*ext{
        "png"=>"image/png","jpg"|"jpeg"=>"image/jpeg","webp"=>"image/webp","bmp"=>"image/bmp",
        "gif"=>"image/gif","svg"=>"image/svg+xml","pdf"=>"application/pdf","json"=>"application/json",
        "txt"|"md"|"csv"|"html"|"htm"|"xml"|"ts"|"js"|"proto"|"graphql"|"yaml"|"yml"|"xsd"=>"text/plain; charset=utf-8",
        _=>"application/octet-stream"
    }
}
pub(super) fn private(path:&Path,body:&[u8],token:&str)->Result<()>{
    if body.len()>4*1024*1024{return Err(large())}
    if !token.is_empty()&&body.windows(token.len()).any(|v|v==token.as_bytes()){return Err(denied())}
    match std::str::from_utf8(body){
        Ok(value) if !crate::library::remote::redact(&mut json!(value),token)=>Ok(()),
        Err(_) if matches!(mime(path),"image/png"|"image/jpeg"|"image/gif"|"image/bmp"|"image/webp"|"application/pdf")=>Ok(()),
        _=>Err(denied())
    }
}
pub(super) fn get(path:&Path,remote:bool,token:&str)->Result<Response>{
    let body=files::read(path,MAX).map_err(|_|bad())?
        .ok_or_else(||err(StatusCode::NOT_FOUND,"참조 파일을 찾을 수 없습니다."))?;
    if remote{private(path,&body,token)?}
    let kind=mime(path);
    let disposition=if kind=="application/octet-stream"{"attachment"}else{"inline"};
    Ok(([("content-type",kind),("content-disposition",disposition),("cache-control","no-store"),
        ("x-content-type-options","nosniff"),("content-security-policy","sandbox; default-src 'none'; style-src 'unsafe-inline'")],body).into_response())
}
