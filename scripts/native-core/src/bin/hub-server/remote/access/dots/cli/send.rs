use super::*;
use std::io::Write;
const LIMIT:usize=20*1024*1024;
pub(super) fn attach(c:&mut Command,b:&V)->Result<tempfile::TempDir>{
    let a=rows(b);
    if a.is_empty()||a.len()>10{return Err(INVALID)}
    let dir=tempfile::tempdir().map_err(|_|IO)?;
    let mut total=0;
    for (i,f) in a.iter().enumerate(){
        let name=text(&f["name"]);
        let raw=text(&f["buffer"]);
        if !jobs::transfer::name(name)||name.contains('/')||name.chars().count()>180||
            raw.is_empty()||raw.len()>27962028{return Err(INVALID)}
        let data=STANDARD.decode(raw).map_err(|_|INVALID)?;
        total+=data.len();
        if total>LIMIT||f["size"].as_u64()!=Some(data.len()as u64)||STANDARD.encode(&data)!=raw{return Err(INVALID)}
        let d=dir.path().join(i.to_string());
        fs::create_dir(&d).map_err(|_|IO)?;
        let path=d.join(name);
        fs::OpenOptions::new().create_new(true).write(true).open(&path).and_then(|mut v|v.write_all(&data)).map_err(|_|IO)?;
        c.arg("--attach").arg(path).arg("--attach-sha256").arg(crate::hex(&Sha256::digest(&data)));
    }
    Ok(dir)
}
pub(in super::super) fn deliver(op:&str,b:&V)->Result<V>{
    let t=target(b)?;
    let s=text(&b["message"]).trim();
    if s.is_empty()||s.len()>256*1024||s.contains('\0')||op.ends_with("-files")&&!b["files"].is_array(){return Err(INVALID)}
    let mut c=command(&t)?;
    c.arg("send");add_dot(&mut c,&t);c.arg("--stdin");
    let attachments=b.get("files").map(|v|attach(&mut c,v)).transpose()?;
    let _g=WRITE.lock().map_err(|_|IO)?;
    if t.key!=target(b)?.key{return Err(LOGIN)}
    if let Some(k)=b.get("relayKey"){
        if text(k)!=t.key||target(&json!({}))?.key!=t.key{return Err(LOGIN)}
    }
    drop(_g);
    let output=invoke(c,Some(s.as_bytes().to_vec()),if attachments.is_some(){180}else{30});
    query::invalidate();
    Ok(json!({"ok":true,"guideVersion":3,"output":output?}))
}
