use super::*;
fn split<'a>(v:&'a [u8],mark:&[u8])->Result<(&'a [u8],&'a [u8])>{
    let n=v.windows(mark.len()).position(|s|s==mark).ok_or(INVALID)?;
    Ok((&v[..n],&v[n+mark.len()..]))
}
pub(super) fn decode<'a>(body:&'a [u8],kind:&str)->Result<(V,&'a [u8])>{
    let tag=kind.split(';').find_map(|v|v.trim().strip_prefix("boundary=")).ok_or(INVALID)?.trim_matches('"');
    if tag.is_empty()||tag.len()>70||!tag.bytes().all(|b|b.is_ascii_graphic()){return Err(INVALID)}
    let sep=format!("\r\n--{tag}");
    let mut part=body.strip_prefix(&sep.as_bytes()[2..]).ok_or(INVALID)?;
    let mut file=None;
    let mut meta=json!({});
    let mut ended=false;
    for _ in 0..10{
        if part==b"--\r\n"||part==b"--"{ended=true;break}
        let (head,raw)=split(part.strip_prefix(b"\r\n").ok_or(INVALID)?,b"\r\n\r\n")?;
        if head.len()>4096{return Err(INVALID)}
        let first=std::str::from_utf8(head).map_err(|_|INVALID)?.lines().next().ok_or(INVALID)?;
        let attr=|k:&str|first.split(';').find_map(|v|v.trim().strip_prefix(k)).map(|v|v.trim_matches('"'));
        let (v,next)=split(raw,sep.as_bytes())?;
        part=next;
        let field=attr("name=").ok_or(INVALID)?;
        match field{
            "file" if file.is_none()=>{
                file=Some(v);meta["name"]=attr("filename=").ok_or(INVALID)?.into();
            }
            "task"|"note" if v.len()<=2048=>meta[field]=std::str::from_utf8(v).map_err(|_|INVALID)?.into(),
            _=>return Err(INVALID),
        }
    }
    if !ended{return Err(INVALID)}
    Ok((meta,file.ok_or(INVALID)?))
}
#[cfg(test)]
#[test]
fn multipart_exact(){
    let body=b"--sample\r\nContent-Disposition: form-data; name=\"file\"; filename=\"ok.txt\"\r\n\r\ndata\r\n--sample--\r\n";
    let (v,b)=decode(body,"multipart/form-data; boundary=sample").unwrap();
    assert_eq!(v["name"],"ok.txt");
    assert_eq!(b,b"data");
    assert!(decode(body,"multipart/form-data; boundary=wrong").is_err());
}
