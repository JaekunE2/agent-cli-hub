use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
pub(super) async fn show(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri)->Response{
    let host=headers.get("host").and_then(|s|s.to_str().ok()).unwrap_or("");
    if !crate::sessions::local(&headers){return reply(Err(DENIED)).into_response()}
    if let Some(page)=team::page(&uri).await{return page}
    let result=render(h.port,host,uri).await;
    let Ok(body)=result else{return reply(Err(result.unwrap_err())).into_response()};
    ([("content-type","text/html; charset=utf-8"),("x-content-type-options","nosniff"),
      ("cache-control","no-store"),("referrer-policy","no-referrer"),
      ("content-security-policy","frame-ancestors 'self'; base-uri 'none'; object-src 'none'")],body).into_response()
}
async fn render(port:u16,host:&str,uri:Uri)->Result<String>{
    let (id,rest)=uri.path().strip_prefix("/api/webapps/").and_then(|s|s.split_once("/view/")).ok_or(BAD)?;
    let a=all().await.into_iter().find(|a|a["id"]==id).ok_or(UNKNOWN)?;
    let mut target=entry::local(&a).ok_or(DENIED)?;
    if target.port()==Some(port){return Err(DENIED)}
    let src=if let Some(p)=a["page"].as_str(){
        if !rest.is_empty(){return Err(UNKNOWN)}
        let p=p.to_owned();
        let content=task(move||{
            let path=crate::library::files::absolute(&p).map_err(|_|BAD)?;
            if !path.extension().is_some_and(|e|e.eq_ignore_ascii_case("html"))||
                !crate::library::files::directory(path.parent().ok_or(BAD)?).unwrap_or(false){return Err(BAD)}
            let bytes=crate::library::files::read(&path,4*1024*1024).map_err(|_|IO)?.ok_or(IO)?;
            Ok(STANDARD.encode(bytes))
        }).await?;
        format!(r#"sandbox="allow-scripts allow-forms allow-downloads" data-content="{content}""#)
    }else{
        let other=if host.starts_with("localhost:"){"127.0.0.1"}else{"localhost"};
        target.set_host(Some(other)).map_err(|_|BAD)?;
        if !rest.is_empty(){target.set_path(&format!("/{rest}"))}
        let url=target.as_str().replace('&',"&amp;").replace('"',"&quot;").replace('<',"&lt;");
        format!(r#"credentialless src="{url}""#)
    };
    Ok(format!(r#"<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Hub app</title><style>body{{margin:0}}iframe{{width:100vw;height:100dvh;border:0;display:block}}</style><iframe referrerpolicy="no-referrer" title="앱" {src}></iframe><script src="/plugins/web-apps/frame.js"></script>"#))
}
