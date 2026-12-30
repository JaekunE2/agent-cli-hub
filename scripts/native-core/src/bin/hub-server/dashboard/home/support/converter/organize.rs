use super::*;
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Request{
    tool:String,
    #[serde(default)]
    pages:String,
    files:Vec<Entry>,
}
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry{name:String,size:usize}
// Four-byte little-endian JSON size, bounded manifest, then the file payloads in order.
pub(super) fn convert(src:&[u8],limit:usize)->Result<(String,Vec<u8>)>{
    if src.len()<6||src.len()>(32<<20)+65540{return Err(BAD)}
    let size=u32::from_le_bytes(src[..4].try_into().map_err(|_|BAD)?) as usize;
    if size>65536||size>src.len()-4{return Err(BAD)}
    let req:Request=serde_json::from_slice(&src[4..4+size]).map_err(|_|BAD)?;
    if !(1..=40).contains(&req.files.len()){return Err(BAD)}
    let mut bytes=&src[4+size..];
    let mut names=vec![];
    let mut inputs=vec![];
    for Entry{name,size} in req.files{
        if name.trim().is_empty()||name.len()>1024||name.contains(['/', '\\',':'])||
            name.chars().any(char::is_control)||size>bytes.len(){return Err(BAD)}
        let (data,left)=bytes.split_at(size);
        names.push(name);inputs.push(data.to_vec());bytes=left;
    }
    if !bytes.is_empty(){return Err(BAD)}
    let (ext,out)=docs::run(&req.tool,&names,inputs,&req.pages)?;
    if out.len()>limit{return Err(StatusCode::PAYLOAD_TOO_LARGE)}
    Ok((ext.into(),out))
}
