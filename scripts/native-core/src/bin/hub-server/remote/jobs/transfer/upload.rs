use super::*;
use zip::{ZipWriter,write::SimpleFileOptions};
mod scan;
pub(super) use scan::collect;
pub(super) fn archive(list:&[scan::Item])->Result<fs::File>{
    let mut bytes=0u64;
    let mut writer=ZipWriter::new(tempfile::tempfile().map_err(|_|IO)?);
    for (p,key,size,at) in list{
        bytes=bytes.saturating_add(*size);
        if bytes>LIMIT||!files::directory(p.parent().ok_or(REJECT)?).unwrap_or(false){return Err(REJECT)}
        let source=crate::archive::file::checked(p,*size).ok_or(REJECT)?;
        let m=source.metadata().map_err(|_|IO)?;
        if m.modified().ok().and_then(|v|v.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0,|v|v.as_secs())!=*at{
            return Err(CHANGED)
        }
        let opt=SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored).large_file(*size>=u32::MAX as u64);
        writer.start_file(key.as_str(),opt).map_err(|_|REJECT)?;
        if io::copy(&mut source.take(size+1),&mut writer).ok()!=Some(*size){return Err(CHANGED)}
    }
    let mut file=writer.finish().map_err(|_|IO)?;
    file.rewind().map_err(|_|IO)?;
    Ok(file)
}
pub(crate) fn pack(plan:&V)->Result<Option<fs::File>>{
    if rows(&plan["sources"]).is_empty(){return Ok(None)}
    archive(&collect(plan)?).map(Some)
}
