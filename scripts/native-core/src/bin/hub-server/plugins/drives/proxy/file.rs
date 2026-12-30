use super::*;

pub(super) async fn serve(d:&Drive,path:&str,overwrite:bool,req:Request)->Result<Response>{
    let method=req.method().clone();
    let mut r=d.request(method.clone(),"file")?.query(&[("path",path)]);
    if method==Method::PUT{
        if overwrite{r=r.query(&[("overwrite","1")]);}
        let body=axum::body::to_bytes(req.into_body(),64*MIB).await.map_err(|_|LIMIT)?;
        return Ok(Json(client::value(r.header("content-type","application/octet-stream").body(body)).await?).into_response())
    }
    if method!=Method::GET{return Err(UNKNOWN)}
    if let Some(range)=req.headers().get("range"){
        let s=range.to_str().map_err(|_|BAD)?;
        if s.len()>56||!s.strip_prefix("bytes=").is_some_and(|s|s.bytes().all(|c|c.is_ascii_digit()||c==b'-')){
            return Err(BAD)
        }
        r=r.header("range",range.clone());
    }
    let upstream=client::send(r).await?;
    let name=path.rsplit('/').next().ok_or(BAD)?;
    let safe=percent_encoding::utf8_percent_encode(name,percent_encoding::NON_ALPHANUMERIC);
    let mut response=Response::builder().status(upstream.status())
        .header("content-type","application/octet-stream")
        .header("content-disposition",format!("attachment; filename*=UTF-8''{safe}"))
        .header("x-content-type-options","nosniff")
        .header("cache-control","private, no-store");
    for k in ["content-length","content-range","accept-ranges"]{
        if let Some(v)=upstream.headers().get(k){response=response.header(k,v)}
    }
    let stream=futures_util::stream::try_unfold(upstream,|mut r|async move{
        Ok::<_,reqwest::Error>(r.chunk().await?.map(|part|(part,r)))
    });
    response.body(Body::from_stream(stream)).map_err(|_|DOWN)
}
