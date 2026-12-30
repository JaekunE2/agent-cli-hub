use super::*;
mod api;
pub fn english(dir:&Path)->bool{
    let cfg=store::read(&dir.with_file_name("hub").join("config.json")).unwrap_or_default();
    let locale=env::var("ACH_LANG").unwrap_or_else(|_|text(&cfg["lang"]).into());
    if !locale.is_empty(){return !locale.to_lowercase().starts_with("ko")}
    #[cfg(windows)]{
        #[link(name="kernel32")]
        extern "system"{fn GetUserDefaultUILanguage()->u16;}
        unsafe{GetUserDefaultUILanguage()&1023!=18}
    }
    #[cfg(not(windows))]
    { !env::var("LANG").unwrap_or_default().starts_with("ko") }
}
fn error(status:u16,msg:&str)->Response{
    (StatusCode::from_u16(status).unwrap(),Json(json!({"error":msg}))).into_response()
}
pub async fn handle(State(s):State<App>,req:Request)->Response{
    let mut res=dispatch(s,req).await;
    res.headers_mut().insert("cache-control","no-store".parse().unwrap());
    res.headers_mut().insert("x-content-type-options","nosniff".parse().unwrap());
    res
}
async fn dispatch(s:App,req:Request)->Response{
    let host=req.headers().get("host").and_then(|v|v.to_str().ok()).unwrap_or("");
    if !s.share&&host!=format!("127.0.0.1:{}",s.port)&&host!=format!("localhost:{}",s.port){
        return error(403,"forbidden host")
    }
    let path=req.uri().path();
    if path.starts_with("/api/"){
        if path=="/api/token"||req.method()!="GET"&&(s.readonly||
            req.headers().get("x-dashboard").is_none_or(|v|v!="1")){
            return error(403,"forbidden")
        }
        return match api::route(s,req).await{
            Ok((code,v))=>(StatusCode::from_u16(code).unwrap(),Json(v)).into_response(),
            Err(msg)=>error(400,&msg)
        }
    }
    if req.method()!="GET"{return error(405,"method not allowed")}
    let (file,mime)=match path{
        "/"|"/index.html"=>(if s.en{"index.en.html"}else{"index.html"},"text/html; charset=utf-8"),
        "/icon-openai.png"|"/icon-claude.png"=>(&path[1..],"image/png"),
        _=>return error(404,"not found")
    };
    match fs::read(s.dir.join("public").join(file)){
        Ok(bytes)=>([("content-type",mime)],bytes).into_response(),
        Err(_)=>error(404,"not found")
    }
}
