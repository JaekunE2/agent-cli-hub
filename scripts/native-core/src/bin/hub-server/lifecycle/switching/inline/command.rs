use super::*;
pub(super) fn make(spec:&V)->Result<String>{
    let model=text(&spec["model"]);
    let effort=text(&spec["effort"]);
    if model.len()>80||model.starts_with('-')||!model.bytes().all(|c|c.is_ascii_alphanumeric()||b"._-".contains(&c))||
        !matches!(effort,""|"minimal"|"low"|"medium"|"high"|"xhigh"|"max"|"ultra"|"persistent"){
        return Err(skip("지원되는 모델과 추론 강도를 선택하세요."))
    }
    let mut cmd=String::from("/model");
    if !model.is_empty(){cmd.push(' ');cmd.push_str(model)}
    if !effort.is_empty(){cmd.push_str(" --reasoning=");cmd.push_str(effort)}
    match spec["serviceTier"].as_str(){
        Some("fast")=>cmd.push_str(" --speed=fast"),
        Some("default")=>cmd.push_str(" --speed=standard"),
        None=>{},
        _=>return Err(stale())
    }
    if cmd=="/model"{return Err(skip("현재 대화에 적용할 모델을 선택하세요."))}
    Ok(cmd)
}

#[test]
fn model_command_scopes_effort_and_rejects_user_input(){
    let cmd=|v:V|make(&v);
    assert_eq!(cmd(json!({"model":"gpt-6.3-astra","effort":"max","serviceTier":"fast"})).unwrap(),
        "/model gpt-6.3-astra --reasoning=max --speed=fast");
    assert_eq!(cmd(json!({"effort":"high"})).unwrap(),"/model --reasoning=high");
    assert_eq!(cmd(json!({"model":"gpt-5","serviceTier":"default"})).unwrap(),"/model gpt-5 --speed=standard");
    for bad in ["","--speed=fast","/exit","gpt-5\ncommand","a b"]{assert!(cmd(json!({"model":bad})).is_err())}
    assert!(cmd(json!({"effort":"bad"})).is_err());
}
