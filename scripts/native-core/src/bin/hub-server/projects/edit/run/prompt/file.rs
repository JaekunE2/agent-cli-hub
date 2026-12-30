use super::*;
pub(super) fn prepare(body:String)->Output{
    if body.len()>131072||body.chars().any(|c|c.is_control()&&!matches!(c,'\n'|'\t')){
        return Err(conflict("작업 지시가 너무 길거나 제어 문자가 포함되어 있습니다."))
    }
    let wire=crate::projects::plan::project_prompt(body)
        .filter(|s|crate::schedule_term::prompt(s))
        .ok_or_else(||conflict("작업 지시 파일을 확인하세요. 기존 파일은 유지했습니다."))?;
    Ok(V::String(wire))
}
