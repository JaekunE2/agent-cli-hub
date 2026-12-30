use super::*;
pub(super) fn zip(files:&[String],src:Vec<Vec<u8>>)->Result<Vec<u8>>{
    let mut zip=zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let options=zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated).compression_level(Some(1));
    let mut names=std::collections::HashSet::new();
    for (f,data) in files.iter().zip(src){
        let name=Path::new(f).file_name().and_then(|v|v.to_str()).ok_or(BAD)?;
        if name.ends_with(['.',' '])||name.contains(['\\','/',':'])||name.chars().any(char::is_control)||
            matches!(name,"__proto__"|"constructor"|"toString"|"valueOf"|"hasOwnProperty"|"isPrototypeOf"|
                "propertyIsEnumerable"|"toLocaleString"|"__defineGetter__"|"__defineSetter__"|"__lookupGetter__"|"__lookupSetter__")||
            !names.insert(name.to_lowercase()){return Err(BAD)}
        zip.start_file(name,options).map_err(|_|IO)?;
        zip.write_all(&data).map_err(|_|IO)?;
    }
    Ok(zip.finish().map_err(|_|IO)?.into_inner())
}
