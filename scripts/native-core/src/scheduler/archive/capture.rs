use super::*;
use std::io::Write;
pub(super) fn capture(dir:&Path,b:&V,now:i64)->Option<V>{
    let mut r=b["ref"].clone();
    let size=r["size"].as_u64()?;
    if size>MAX{return Some(json!("oversize"))}
    let bytes=file::read(Path::new(b["real"].as_str()?),&r,true)?;
    let mut builder=fs::DirBuilder::new();
    #[cfg(unix)]{use std::os::unix::fs::DirBuilderExt;builder.mode(0o700);}
    builder.recursive(true).create(dir).ok()?;
    retention::prune(dir,now,Some(size),"")?;
    r["archive"]=json!({"at":now,"digest":digest(&bytes)});
    let path=name::filename(dir,b,&r)?;
    let mut opts=fs::OpenOptions::new();
    #[cfg(unix)]{use std::os::unix::fs::OpenOptionsExt;opts.mode(0o600);}
    let mut f=opts.write(true).create_new(true).open(&path).ok()?;
    f.write_all(&bytes).ok()?;
    Some(r["archive"].take())
}

