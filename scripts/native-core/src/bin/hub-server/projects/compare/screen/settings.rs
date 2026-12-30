use super::*;
pub(in crate::projects::compare) fn read(input:&V)->Checked<V>{
    if input.is_null()||input==false{return Ok(V::Null)}
    if crate::browser::executable().is_none(){
        return Err(err(StatusCode::CONFLICT,"이 환경에서는 화면 검증을 사용할 수 없습니다. 공통 테스트를 선택하세요."))
    }
    let entry=s(&input["entry"]);
    let expected=s(&input["expected"]).trim();
    let selector=s(&input["selector"]).trim();
    if entry.encode_utf16().count()>260||!entry.to_lowercase().ends_with(".html")||
        entry.split('/').any(|v|v.is_empty()||v.starts_with(['.',' '])||v.ends_with(['.',' '])||
            v.contains([':','\\','?','#'])||v.chars().any(char::is_control))||
        !crate::git_review::code_allowed(entry)||expected.is_empty()||expected.encode_utf16().count()>200||
        !input["selector"].is_null()&&!input["selector"].is_string(){return Err(bad())}
    let list=if let Some(actions)=input.get("actions"){
        if !selector.is_empty()||rows(actions).is_empty(){return Err(bad())}
        rows(actions).to_vec()
    }else if !selector.is_empty(){vec![json!({"type":"click","selector":selector})]}else{vec![]};
    if list.len()>30{return Err(bad())}
    let mut actions=vec![];
    for a in list{
        let sel=s(&a["selector"]).trim();
        if !matches!(s(&a["type"]),"click"|"fill")||sel.is_empty()||sel.encode_utf16().count()>300||
            a["type"]=="fill"&&a["text"].as_str().is_none_or(|v|v.encode_utf16().count()>500){return Err(bad())}
        let mut row=json!({"type":a["type"],"selector":sel});
        if a["type"]=="fill"{row["text"]=a["text"].clone()}
        actions.push(row);
    }
    let cfg=json!({"entry":entry,"expected":expected,"selector":selector,"actions":actions});
    let text=cfg.to_string();
    if crate::redaction::clean(&text,"")!=text{return Err(bad())}
    Ok(cfg)
}
