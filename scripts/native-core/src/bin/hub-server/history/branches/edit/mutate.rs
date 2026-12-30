use super::*;
pub(super) fn line(raw:&[u8],s:&Snapshot,value:&str)->Option<Vec<u8>>{
    if !raw.ends_with(b"\n"){return None}
    let mut e=serde_json::from_slice::<V>(raw).ok()?;
    let codex=s.src.agent=="codex";
    let key=if codex{
        if e["type"]!="response_item"||e["payload"]["type"]!="message"||e["payload"]["role"]!=s.role{return None}
        "payload"
    }else{
        if e["type"]!=s.role||e["sessionId"].is_string()&&e["sessionId"]!=s.src.id{return None}
        "message"
    };
    let field=e[key].as_object_mut()?.get_mut("content")?;
    if field.is_string(){*field=json!(value)}
    else{
        let parts=field.as_array_mut()?;
        if !parts.iter().any(|p|matches!(text(&p["type"]),"input_text"|"text"|"output_text")){return None}
        parts.retain(|p|!matches!(text(&p["type"]),"input_text"|"text"|"output_text"));
        let kind=if !codex{"text"}else if s.role=="user"{"input_text"}else{"output_text"};
        parts.insert(0,json!({"type":kind,"text":value}));
    }
    let mut output=serde_json::to_vec(&e).ok()?;
    if raw.ends_with(b"\r\n"){output.push(b'\r')}
    output.push(b'\n');
    Some(output)
}
