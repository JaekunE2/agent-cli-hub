use super::*;
pub(super) fn project(s:&Store,query:&str,sid:&str,token:&str)->Option<String>{
    let dir=s.dir(false).ok()??;
    let links=links::load().ok()?;
    let group=links.group(sid,"").0;
    let hidden=history::policy::read()?.hidden;
    let mut rows=if let Some(cache)=catalog::load(&dir,token){
        let mut rows=vec![];
        for (id,(_,raw)) in cache.iter().rev(){
            let (body,session,g)=links.parse(raw);
            if hidden.contains(session){continue}
            let preview=cut(body.split_once('\n').map_or(body,|(_,v)|v).trim(),900);
            rows.push(json!({"id":id,"session":session,"group":g,"preview":preview}));
        }
        rows
    }else{
        let q=json!({"action":"list","forRecall":true});
        let mut rows=notes::run(s,&q,token,None).ok()?["notes"].as_array()?.clone();
        rows.retain(|r|!hidden.contains(text(&r["session"])));
        rows
    };
    for row in &mut rows{row["related"]=json!(group!="_ungrouped"&&row["group"]==group)}
    let ranked=rank::project(query,&rows,sid);
    let mut out=vec![];
    let n=if ranked.len()>1{210}else{400};
    for (kind,row) in ranked{
        let id=text(&row["id"]);
        let Some(raw)=catalog::read(&dir,id,token)else{continue};
        let (body,session,_)=links.parse(&raw);
        let preview=body.split_once('\n').map_or(body,|(_,v)|v).trim();
        let indexed=text(&row["preview"]);
        if !preview.starts_with(indexed)||session!=text(&row["session"]){continue}
        let body=if evidence::stale(s,row)==Some(true){
            format!("파일 변경 여부 재확인 필요 · {}",turns::summary(indexed.lines().next().unwrap_or(""),token))
        }else{turns::summary(indexed,token)};
        if !body.is_empty(){out.push(format!("({kind} {}) {}",&id[..10],cut(&body,n)))}
    }
    Some(cut(&out.join("\n"),640))
}
