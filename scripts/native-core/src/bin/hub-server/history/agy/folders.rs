use super::*;
fn decode(uri:&str)->Option<String>{
    let path=uri.strip_prefix("file:///")?;
    if path.is_empty()||path.contains(['?','#','\\'])||path.starts_with('/')||
        uri.len()>24576||uri.to_ascii_lowercase().contains("%2f")||uri.to_ascii_lowercase().contains("%5c"){return None}
    let path=percent_encoding::percent_decode_str(path).decode_utf8().ok()?;
    #[cfg(not(windows))]let path=format!("/{path}");
    let dir=local::absolute(&path).ok()?;
    Some(dir.to_str()?.to_owned())
}

pub(super) fn parse(raw:&str)->Option<Vec<String>>{
    let fields:Vec<String>=serde_json::from_str(raw).ok()?;
    if fields.len()>32{return None}
    let mut result=Vec::<String>::new();
    for field in fields{
        // Never promote an ambiguous workspace just because one URI was invalid.
        let dir=decode(&field)?;
        if !result.iter().any(|d|if cfg!(windows){d.eq_ignore_ascii_case(&dir)}else{*d==dir}){
            result.push(dir)
        }
    }
    Some(result)
}
