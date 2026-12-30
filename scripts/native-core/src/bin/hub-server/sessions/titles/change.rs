use super::*;
use crate::history::catalog;
pub(in crate::sessions) fn rename(b:&V,terms:&[V])->Result<V>{
    let input=text(&b["id"]).trim();
    let synthetic=input.strip_prefix("term:");
    let tid=if let Some(n)=b["termId"].as_u64(){n.to_string()}
        else{b["termId"].as_str().or(synthetic).unwrap_or("").to_string()};
    if synthetic.is_some_and(|s|s!=tid)||!tid.is_empty()&&!session(&format!("term:{tid}")){return Err(INVALID)}
    let term=if tid.is_empty(){None}else{
        Some(terms.iter().find(|t|t["id"]==tid).ok_or((Code::NOT_FOUND,"터미널을 찾을 수 없습니다."))?)
    };
    if let Some(t)=term{
        if b.get("expectedStartedAt").is_some_and(|s|*s!=t["startedAt"]){return Err(CONFLICT)}
    }
    let linked=term.map(|t|text(&t["sessionId"])).unwrap_or("");
    let id=if synthetic.is_some()||input.is_empty(){linked}else{input};
    let name=cut(b["title"].as_str().ok_or(INVALID)?.trim(),140);
    if name.chars().any(char::is_control){return Err(INVALID)}
    let mut base=term.map(|t|text(&t["title"]).to_owned()).unwrap_or_default();
    if id.is_empty(){
        save(&slot(term.ok_or(INVALID)?),&name,None)?;
    }else{
        if !archive::valid(id)||!linked.is_empty()&&linked!=id{return Err(INVALID)}
        let rules=policy::read().ok_or(IO)?;
        if rules.hidden.contains(id){return Err(INVALID)}
        if name.is_empty()||linked.is_empty(){
            if let Some(src)=catalog::lookup(id){
                if let Some(info)=catalog::preview(&src){base=if info.title.is_empty(){info.first}else{info.title};}
            }else if linked.is_empty()&&!terms.iter().any(|t|t["sessionId"]==id){return Err(INVALID)}
        }
        save(id,&name,None)?;
    }
    Ok(json!({"ok":true,"title":(!name.is_empty()).then_some(&name),"sessionId":(!id.is_empty()).then_some(id),
        "displayTitle":if name.is_empty(){base}else{name}}))
}
