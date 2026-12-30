use super::*;
const BEGIN:&str="<!-- hub-wiki:start -->";
const END:&str="<!-- hub-wiki:end -->";
const INVALID:&str="자동 갱신 영역과 AI 응답을 확인하세요.";
pub(super) fn plan(pages:&[Value],summary:&str,job:&Value,result:&Value)->Output{
    let tasks=result["tasks"].as_array().filter(|v|(1..=6).contains(&v.len())).ok_or(INVALID)?;
    let source=text(&job["id"]).strip_suffix(".md").ok_or(INVALID)?;
    let ids=tasks.iter().enumerate().map(|(i,t)|{
        let id=if i==0{summary}else{text(&t["id"])};
        pages.iter().map(|p|text(&p["id"])).find(|p|p.eq_ignore_ascii_case(id)).unwrap_or(id)
    }).collect::<Vec<_>>();
    let mut items=vec![];
    for (&id,task) in ids.iter().zip(tasks){
        let (category,title)=id.strip_suffix(".md").and_then(|id|id.split_once('/')).ok_or(INVALID)?;
        let body=text(&task["text"]).trim();
        if title.contains('/')||body.is_empty()||body.contains("<!--")||body.contains("[["){return Err(INVALID.into())}
        let prior=pages.iter().find(|p|p["id"]==id);
        let initial=format!("# {title}\n");
        let old=prior.map_or(initial.as_str(),|p|text(&p["text"]));
        let mut links=vec![format!("[[{source}]]")];
        for &other in &ids{
            if other!=id{links.push(format!("[[{}]]",other.strip_suffix(".md").ok_or(INVALID)?))}
        }
        let mut block=format!("{BEGIN}\n\n{body}\n\n출처: {}\n\n{END}",links.join(" · "));
        let updated=if !old.contains(BEGIN)&&!old.contains(END){format!("{old}\n{block}\n")}
        else{
            let (before,rest)=old.split_once(BEGIN).ok_or(INVALID)?;
            let (previous,after)=rest.split_once(END).ok_or(INVALID)?;
            if old.matches(BEGIN).count()!=1||old.matches(END).count()!=1{return Err(INVALID.into())}
            let keep=previous.lines().filter(|s|!s.starts_with("<!-- wiki-source:")).collect::<Vec<_>>().join("\n");
            if id!=summary&&!keep.trim().is_empty(){
                block=block.replacen(BEGIN,&format!("{BEGIN}\n\n{}",keep.trim()),1);
            }
            format!("{before}{block}{after}")
        };
        items.push(json!({"category":category,"title":title,"text":updated,
            "id":prior.map(|p|&p["id"]),"revision":prior.map(|p|&p["revision"])}));
    }
    Ok(json!({"raw":job["id"],"sourceHash":job["hash"],"items":items}))
}
