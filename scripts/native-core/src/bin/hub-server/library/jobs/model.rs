use super::*;
mod ask;
pub(super) fn generate(h:&Hub,job:&Value,state:&Value)->Output{
    if !valid(&job["agent"])||state["binding"]!=job["binding"]{return Err(REFRESH.into())}
    let pages=state["pages"].as_array().ok_or(STALE)?;
    let source=pages.iter().find(|p|p["id"]==job["id"]&&p["sourceHash"]==job["hash"]&&p["sourceHash"].is_string()).ok_or(STALE)?;
    let raw=text(&source["id"]);
    let title=raw.strip_prefix("raw/").and_then(|s|s.strip_suffix(".md"))
        .filter(|s|!s.contains('/')&&s.encode_utf16().count()<=74).ok_or(STALE)?;
    let summary=format!("concepts/자료 · {title}.md");
    let mark=format!("<!-- wiki-source:{}:{} -->",digest(raw.as_bytes()),text(&job["hash"]));
    if source["needsLearning"]!=true&&pages.iter().any(|p|p["id"]==summary&&text(&p["text"]).contains(&mark)){
        return Ok(Value::Null)
    }
    let mut context=vec![];
    let mut budget=5500;
    let words:Vec<_>=title.split_whitespace().filter(|w|w.chars().count()>1).collect();
    for p in pages{
        let id=text(&p["id"]);
        if !matches!(id.split('/').next(),Some("concepts"|"entities"|"comparisons")){continue}
        let preview=if words.iter().any(|w|id.contains(w)){
            text(&p["text"]).chars().take(400).collect::<String>()
        }else{String::new()};
        let entry=json!({"id":id,"previous":preview});
        let n=entry.to_string().encode_utf16().count();
        if n>budget||context.len()>=50{break}
        budget-=n;
        context.push(entry)
    }
    let body=ask::digest_source(h,job,text(&source["text"]))?;
    let result=ask::call(h,job,"첫 항목은 id가 summary인 원문 요약입니다. 이어서 기존 개념·인물·도구·비교를 우선 재사용해 1~5건의 문서를 제안합니다. id 형식은 concepts/제목.md, entities/제목.md, comparisons/제목.md 중 하나입니다. 요청과 실제 검증 결과, 이전·변경점, 불확실성을 구분하세요.",
        json!({"원문":body,"문서":context,"제목":title,"작성규칙":state["schema"]}))?;
    merge::plan(pages,&summary,job,&result)
}
