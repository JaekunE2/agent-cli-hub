use super::*;
fn highlight(row:&V,region:&V)->String{
    let style="outline:3px solid Highlight!important;box-shadow:0 0 0 5px Canvas!important;scroll-margin:15vh 10vw";
    if let Some(id)=region["selector"].as_str(){
        return format!(r#"<style>{id}{{{style}}}html:not(:has({id}))::after{{content:"지정한 요소를 찾을 수 없습니다";position:fixed;top:4px;left:4px;background:Canvas;color:CanvasText;z-index:2147483647}}</style>"#)
    }
    let r=&region["rect"];
    let id=text(&row["id"]);
    format!(r#"<span id="review-{id}" role="img" aria-label="코멘트 위치" style="position:absolute;pointer-events:none;z-index:2147483647;left:{}px;top:{}px;width:{}px;height:{}px;{}"></span>"#,
        r[0],r[1],r[2].as_f64().unwrap_or(4.).max(4.),r[3].as_f64().unwrap_or(4.).max(4.),style)
}
pub(super) fn serve(book:&Book,id:&str,ver:&str,focus:bool)->Result<Response,Fail>{
    let row=book.row(id)?;
    if row["state"]=="discarded"||ver=="after"&&!matches!(text(&row["state"]),"ready"|"done"){return Err(missing())}
    let path=book.file_for(&row,ver)?;
    let (file,info)=metadata::inspect(&path)?.ok_or_else(missing)?;
    if info["size"].as_u64().is_none_or(|n|n>LIMIT as u64){return Err(denied())}
    let region=region::parse(&row);
    if focus&&info["kind"]=="html"&&region.is_object(){
        let mut bytes=files::read(&path,LIMIT).map_err(|_|error())?.ok_or_else(missing)?;
        bytes.extend_from_slice(highlight(&row,&region).as_bytes());
        return Ok(([("content-type","text/html; charset=utf-8"),("x-content-type-options","nosniff"),
            ("cache-control","no-store"),("referrer-policy","no-referrer"),
            ("content-security-policy","sandbox; default-src 'none'; frame-ancestors 'self'; style-src 'unsafe-inline'; img-src data:")],bytes).into_response())
    }
    stream::reply(file,&info,&HeaderMap::new(),false)
}
