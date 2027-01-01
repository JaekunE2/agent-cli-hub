use super::*;

fn client(v:&V)->bool{
    let s=text(v);
    s.len()==32&&s.bytes().all(|b|b.is_ascii_hexdigit())
}
fn revision(v:&V)->bool{
    v.is_u64()||v.as_str().is_some_and(|s|!s.is_empty()&&s.len()<=128&&!s.chars().any(char::is_control))
}
pub(super) fn input(h:&HeaderMap,data:&[u8])->Result<V>{
    if !h.get("content-type").and_then(|v|v.to_str().ok())
        .is_some_and(|s|s.split(';').next()==Some("application/json")){return Err(BAD)}
    let v:V=serde_json::from_slice(data).map_err(|_|BAD)?;
    let n=v.as_object().ok_or(BAD)?.len();
    if !client(&v["client"]){return Err(BAD)}
    let question=text(&v["text"]);
    match text(&v["op"]){
        "home" if n==2=>Ok(v),
        "phone" if n==4&&revision(&v["rev"])&&!question.trim().is_empty()&&
            question.encode_utf16().count()<=200&&!question.chars().any(char::is_control)=>Ok(v),
        _=>Err(BAD)
    }
}
// The room response can also contain unrelated conversations. Only expose the command preview.
pub(super) fn output(v:&V,home:bool)->Result<V>{
    if !revision(&v["rev"]){return Err(FAILED)}
    if home{
        if !v["state"].is_string(){return Err(FAILED)}
        let target=&v["target"];
        return Ok(json!({"state":clean(&v["state"],32),"rev":v["rev"],
            "target":!target.is_null()&&target!=false&&target!=""}))
    }
    if !client(&v["client"])||(!v["steps"].is_array()&&!v["notice"].is_string()){return Err(FAILED)}
    let steps=rows(&v["steps"]).iter().take(32).map(|s|json!({"kind":clean(&s["kind"],32)})).collect::<Vec<_>>();
    Ok(json!({"client":v["client"],"rev":v["rev"],"steps":steps,"notice":clean(&v["notice"],300)}))
}
