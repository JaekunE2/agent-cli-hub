use super::*;
use std::io::Write;

fn valid(r:&V)->bool{
    r["id"].is_string()&&r["path"].is_string()&&r["status"].is_string()&&
        (r["kind"]!="behavior"||r["criteria"]["behavior"].is_string())
}

// The caller holds sessions::WRITE. Do not replace a damaged history until
// the exact original is saved and the new record passes its own checks.
pub(super) fn read(file:&File)->ResultRun<(Vec<V>,Option<Vec<u8>>)>{
    let Some(raw)=file.read_bytes().map_err(|_|failed())? else{return Ok((vec![],None))};
    let bytes=raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&raw);
    let rows=serde_json::from_slice::<Vec<V>>(bytes).ok();
    if rows.as_ref().is_some_and(|v|v.iter().all(valid)){return Ok((rows.unwrap_or_default(),None))}
    Ok((rows.unwrap_or_default().into_iter().filter(valid).collect(),Some(raw)))
}

pub(super) fn backup(raw:&[u8])->ResultRun<()>{
    let id=crate::schedule::storage::digest(raw);
    let name=format!("{FILE}.damaged-{id}");
    let prior=File::open(&name).and_then(|f|f.read_bytes()).map_err(|_|failed())?;
    if let Some(bytes)=prior{
        return if bytes==raw{Ok(())}else{Err(failed())}
    }
    let mut tmp=tempfile::NamedTempFile::new_in("data").map_err(|_|failed())?;
    tmp.write_all(raw).and_then(|_|tmp.as_file().sync_all()).map_err(|_|failed())?;
    tmp.persist_noclobber(name).map_err(|_|failed())?;
    eprintln!("검증 이력의 손상된 원본을 data 폴더에 보관했습니다.");
    Ok(())
}
