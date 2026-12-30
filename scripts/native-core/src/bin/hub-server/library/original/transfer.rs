use super::*;
static SUFFIX:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r"\n\n\[원본 파일\]\(files/([a-f0-9]{64}\.(?:pdf|png|jpg|webp))\)\s*$").unwrap());
pub(in crate::library) fn split(page:&mut Value){
    if !text(&page["id"]).starts_with("raw/"){return}
    let body=text(&page["text"]);
    if let Some(m)=SUFFIX.captures(body){
        let name=m[1].to_owned();
        page["text"]=json!(&body[..m.get(0).unwrap().start()]);
        page["original"]=json!(name);
    }
}
pub(in crate::library) fn save(root:&Path,b:&Value,room:usize)->Result<String,String>{
    let id=text(&b["upload"]);
    let mut uploads=PENDING.lock().map_err(|_|BAD)?;
    let u=uploads.get(id).ok_or(ERROR)?;
    if u.at.elapsed()>=TTL||b["binding"]!=u.binding||b["size"]!=u.bytes.len(){return Err(ERROR.into())}
    let buf=uploads.remove(id).ok_or(ERROR)?.bytes;
    drop(uploads);
    let ext=if buf.starts_with(b"%PDF-"){"pdf"}
        else if buf.starts_with(b"\x89PNG\r\n\x1a\n"){"png"}
        else if buf.starts_with(b"\xff\xd8\xff"){"jpg"}
        else if buf.starts_with(b"RIFF")&&buf.get(8..12)==Some(&b"WEBP"[..]){"webp"}
        else{return Err(ERROR.into())};
    let name=format!("{}.{ext}",digest(&buf));
    let suffix=format!("\n\n[원본 파일](files/{name})");
    if suffix.len()>room{return Err(ERROR.into())}
    let dir=root.join("raw/files");
    files::ensure(&dir)?;
    let file=dir.join(name);
    if let Some(existing)=files::read(&file,24*MB)?{
        if existing!=buf{return Err(ERROR.into())}
    }else{files::create(&file,&buf)?}
    Ok(suffix)
}
pub(in crate::library) fn read(b:&Value,token:&str)->Result<Vec<u8>,String>{
    let c=config::load()?;
    if c.external||b["binding"]!=c.binding||!files::directory(&c.root)?{return Err(REFRESH.into())}
    let scan=scan::collect(&c.root,token)?;
    let p=scan.pages.iter().find(|p|p["id"]==b["id"]).ok_or(ERROR)?;
    let name=p["original"].as_str().ok_or(ERROR)?;
    let dir=c.root.join("raw/files");
    if !files::directory(&dir)?{return Err(ERROR.into())}
    let bytes=files::read(&dir.join(name),24*MB)?.ok_or(ERROR)?;
    if digest(&bytes)!=name[..64]{return Err(ERROR.into())}
    Ok(bytes)
}
