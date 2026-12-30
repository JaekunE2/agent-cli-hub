use super::*;
pub(super) fn prepare(h:&Hub,mut b:V)->Result<V,Reply>{
    if b["nativeSlash"]==true||b["interactiveReply"]==true{return Ok(b)}
    let Some(raw)=b["text"].as_str().filter(|s|!s.is_empty()&&!s.trim_start().starts_with('/'))else{return Ok(b)};
    if b["action"]=="edit"&&raw.encode_utf16().count()>100000{return Err(fail("INVALID_INPUT","입력 길이를 확인하세요."))}
    let wrapped=crate::projects::plan::prepare_chat(raw,"",&h.auth.token)
        .map_err(|msg|fail("PROMPT_STORAGE",msg))?;
    if raw!=wrapped{b["_prompt"]=json!(wrapped)}
    Ok(b)
}
