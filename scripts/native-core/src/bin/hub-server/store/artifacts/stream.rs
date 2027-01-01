use super::*;
use std::io::{Read,Seek,SeekFrom};
use axum::body::Body;
use futures_util::StreamExt;
mod preview;
pub(super) fn version(file:&fs::File)->Option<String>{
    let meta=file.metadata().ok()?;
    let ns=|stamp:std::time::SystemTime|stamp.duration_since(std::time::UNIX_EPOCH).ok().map(|v|v.as_nanos());
    Some(format!(r#""{}-{}-{}""#,meta.len(),ns(meta.modified().ok()?)?,meta.created().ok().and_then(ns).unwrap_or(0)))
}
fn range(s:&str,n:u64)->Option<(u64,u64)>{
    let (a,b)=s.strip_prefix("bytes=")?.split_once('-')?;
    if n==0{return None}
    if a.is_empty(){
        let count=b.parse::<u64>().ok()?;
        return (count>0).then_some((n.saturating_sub(count),n))
    }
    let start=a.parse().ok()?;
    let end=if b.is_empty(){n}else{b.parse::<u64>().ok()?.saturating_add(1).min(n)};
    (start<end).then_some((start,end))
}
pub(super) fn reply(f:fs::File,info:&V,h:&HeaderMap,dl:bool)->Result<Response,Fail>{
    serve(f,info,h,dl,false)
}
pub(super) fn artifact(f:fs::File,info:&V,h:&HeaderMap,q:&Params)->Result<Response,Fail>{
    let flag=|key:&str|q.get(key).is_some_and(|v|v=="1");
    serve(f,info,h,flag("dl"),flag("hub_menu"))
}
fn serve(mut f:fs::File,info:&V,h:&HeaderMap,dl:bool,menu:bool)->Result<Response,Fail>{
    let size=info["size"].as_u64().ok_or_else(error)?;
    let (mime,ext)=(metadata::media::kind(text(&info["ext"])).1,text(&info["name"]));
    let name=percent_encoding::utf8_percent_encode(ext,percent_encoding::NON_ALPHANUMERIC);
    let mode=if dl||mime=="application/octet-stream"{"attachment"}else{"inline"};
    let preview=menu&&!dl&&mime.starts_with("text/html")&&!h.contains_key("range");
    let (policy,extra)=preview::response(preview);
    let mut head=Response::builder()
        .header("content-type",mime).header("cache-control","no-store")
        .header("x-content-type-options","nosniff").header("referrer-policy","no-referrer")
        .header("content-security-policy",policy)
        .header("content-disposition",format!("{mode}; filename*=UTF-8''{name}"))
        .header("accept-ranges","bytes");
    let etag=if content::eligible(text(&info["ext"]))&&size<=content::LIMIT{
        let digest=content::fingerprint(&f).ok_or_else(changed)?;
        content::tag(&f,&digest)
    }else{version(&f)};
    if let Some(tag)=etag{head=head.header("etag",tag)}
    let mut len=size;
    if let Some(value)=h.get("range"){
        let Some((start,end))=value.to_str().ok().and_then(|s|range(s,size))else{
            return Ok((Code::RANGE_NOT_SATISFIABLE,[("content-range",format!("bytes */{size}"))]).into_response())
        };
        f.seek(SeekFrom::Start(start)).map_err(|_|changed())?;
        head=head.status(Code::PARTIAL_CONTENT).header("content-range",format!("bytes {start}-{}/{size}",end-1));
        len=end-start;
    }
    let body=futures_util::stream::try_unfold((f,len),|(mut file,n)|async move{
        if n==0{return Ok::<_,std::io::Error>(None)}
        spawn_blocking(move||{
            let mut buf=vec![0;n.min(64*1024) as usize];
            file.read_exact(&mut buf)?;
            let left=n-buf.len() as u64;
            Ok(Some((buf,(file,left))))
        }).await.map_err(std::io::Error::other)?
    });
    let total=len+extra.as_ref().map_or(0,|b|b.len() as u64);
    let body=body.chain(futures_util::stream::iter(extra.map(Ok)));
    head.header("content-length",total).body(Body::from_stream(body)).map_err(|_|error())
}

#[cfg(test)]
mod tests{
    use super::*;
    use std::io::Write;
    use std::time::Duration;

    #[test]
    fn version_is_stable_on_repeat_reads_and_changes_on_same_size_edit(){
        let mut temp=tempfile::NamedTempFile::new().unwrap();
        temp.write_all(b"hello").unwrap();
        temp.flush().unwrap();
        let initial=temp.as_file().metadata().unwrap().modified().unwrap();
        let v1=version(temp.as_file()).unwrap();
        let v2=version(temp.as_file()).unwrap();
        assert_eq!(v1,v2);
        temp.seek(SeekFrom::Start(0)).unwrap();
        temp.write_all(b"world").unwrap();
        temp.flush().unwrap();
        temp.as_file().set_modified(initial+Duration::from_secs(5)).unwrap();
        let v3=version(temp.as_file()).unwrap();
        assert_ne!(v1,v3);
    }

    #[test]
    fn full_and_range_responses_share_etag(){
        let mut temp=tempfile::NamedTempFile::new().unwrap();
        temp.write_all(b"hello").unwrap();
        temp.flush().unwrap();
        let info=json!({"size":5,"ext":".txt","name":"sample.txt"});
        let full=reply(fs::File::open(temp.path()).unwrap(),&info,&HeaderMap::new(),false).unwrap();
        let mut headers=HeaderMap::new();
        headers.insert("range","bytes=0-2".parse().unwrap());
        let partial=reply(fs::File::open(temp.path()).unwrap(),&info,&headers,false).unwrap();
        assert_eq!(full.status(),Code::OK);
        assert_eq!(partial.status(),Code::PARTIAL_CONTENT);
        let etag=full.headers().get("etag").expect("etag header");
        assert_eq!(Some(etag),partial.headers().get("etag"));
    }
}
