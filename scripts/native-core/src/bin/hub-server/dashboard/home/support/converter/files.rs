use super::*;
use std::{fs,io::{Write,Cursor}};
type Output=(String,Vec<u8>);
fn collect(out:&Path,names:&[V],limit:usize)->Result<Output>{
    if names.is_empty()||names.len()>500{return Err(FAIL)}
    let mut zip=zip::ZipWriter::new(Cursor::new(Vec::new()));
    let opt=zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    let mut left=limit;
    for n in names{
        let p=Path::new(text(n));
        let name=p.strip_prefix(out).map_err(|_|FAIL)?;
        if name.components().any(|c|!matches!(c,std::path::Component::Normal(_)))||
            !installed(p)||!p.canonicalize().map_err(|_|FAIL)?.starts_with(out.canonicalize().map_err(|_|FAIL)?){return Err(FAIL)}
        let raw=read_output(p,left)?;
        left-=raw.len();
        if names.len()==1{
            let ext=name.extension().and_then(|e|e.to_str()).ok_or(FAIL)?.to_ascii_lowercase();
            if !valid(&ext)||ext.contains('.')||raw.is_empty(){return Err(FAIL)}
            return Ok((ext,raw))
        }
        let rel=name.to_str().ok_or(FAIL)?.replace('\\',"/");
        if rel.contains(':')||rel.contains("..")||rel.starts_with('/'){return Err(FAIL)}
        zip.start_file(rel,opt).map_err(|_|FAIL)?;
        zip.write_all(&raw).map_err(|_|IO)?;
    }
    let bytes=zip.finish().map_err(|_|IO)?.into_inner();
    if bytes.len()>limit{return Err(StatusCode::PAYLOAD_TOO_LARGE)}
    Ok(("zip".into(),bytes))
}
pub(super) fn run(q:&V,src:&[u8],limit:usize)->Result<Output>{
    let ext=text(&q["ext"]);
    let to=text(&q["to"]);
    engine::targets(ext,Some(to))?;
    let tmp=tempfile::Builder::new().prefix("hub-filee-").tempdir().map_err(|_|IO)?;
    let input=tmp.path().join(format!("input.{ext}"));
    let out=tmp.path().join("result");
    fs::create_dir(&out).map_err(|_|IO)?;
    fs::write(&input,src).map_err(|_|IO)?;
    let data=engine::invoke(&exe()?,&["convert",input.to_str().ok_or(IO)?,"--to",to,
        "--output",out.to_str().ok_or(IO)?,"--quiet"])?;
    collect(&out,rows(&data["files"][0]["outputs"]),limit)
}
