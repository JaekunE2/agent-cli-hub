use super::*;
use transaction::{File,Change};
const NAME:&str="slash-snippets.json";
fn read(base:&Path,vault:&Path)->Result<(File,Vec<V>)>{
    let file=File::open(vault.join(NAME))?;
    let mut value=match file.json()?{
        Some(v)=>v,
        None=>File::open(base.join("data").join(NAME))?.json()?.unwrap_or_else(||json!([]))
    };
    if value.is_object(){value=value["snippets"].take()}
    let V::Array(items)=value else{return Err(IO)};
    Ok((file,items))
}
fn clean(item:&V)->Result<V>{
    let name=item["name"].as_str().ok_or(INVALID)?;
    let prompt=item["prompt"].as_str().ok_or(INVALID)?;
    if prompt.is_empty()||prompt.encode_utf16().count()>8000||prompt.contains('\0')||name.len()>160{return Err(INVALID)}
    let mut row=json!({"name":name,"prompt":prompt,"title":text(&item["title"])});
    if let Some(time)=item["updatedAt"].as_u64(){row["updatedAt"]=time.into()}
    Ok(row)
}
pub(super) fn export(base:&Path,vault:&Path)->Result<V>{
    let (_,items)=read(base,vault)?;
    Ok(V::Array(items.iter().map(clean).collect::<Result<_>>()?))
}
pub(super) fn import(base:&Path,vault:&Path,rows:&[V],changes:&mut Vec<Change>)->Result<()>{
    if rows.is_empty(){return Ok(())}
    let (file,mut saved)=read(base,vault)?;
    for item in rows{snippets::merge(&mut saved,&clean(item)?)?}
    file.stage(changes,serde_json::to_vec(&saved).map_err(|_|IO)?)
}
