use super::*;
pub(super) fn project(s:&Store,query:&str,sid:&str,agent:&str,profile:Option<&Path>,token:&str)->Option<String>{
    let scope=lookup::Scope::new(s,&V::Null).ok()?;
    let dir=scope.dir.as_ref()?;
    let links=&scope.links;
    let group=links.group(sid,"").0;
    let mut rows=if let Some(cache)=catalog::load(dir,token){
        let mut rows=vec![];
        for (id,(_,raw)) in cache.iter().rev(){
            let (body,session,g)=links.parse(raw);
            if !scope.includes(session,g){continue}
            let preview=cut(body.split_once('\n').map_or(body,|(_,v)|v).trim(),900);
            rows.push(json!({"id":id,"session":session,"group":g,"preview":preview}));
        }
        rows
    }else{
        let q=json!({"action":"list","forRecall":true});
        let mut rows=notes::run(s,&q,token,None).ok()?["notes"].as_array()?.clone();
        rows.retain(|r|scope.includes(text(&r["session"]),text(&r["group"])));
        rows
    };
    let checkpoint=boundary::checkpoint(dir,sid);
    for row in &mut rows{
        row["related"]=json!(group!="_ungrouped"&&row["group"]==group);
        if row["session"]==sid&&checkpoint.iter().any(|id|row["id"]==id.as_str()){
            row["checkpoint"]=json!(true);
        }
    }
    let ranked=rank::project(query,&rows,sid,&usage::load(dir));
    let n=if ranked.len()>1{145}else{400};
    let mut out=vec![];
    let verified=|row:&V|->Option<String>{
        let raw=catalog::read(dir,text(&row["id"]),token)?;
        let (body,session,_)=links.parse(&raw);
        if !session.is_empty()&&!scope.current(session){return None}
        let preview=body.split_once('\n').map_or(body,|(_,v)|v).trim();
        let indexed=text(&row["preview"]);
        if !preview.starts_with(indexed)||session!=text(&row["session"]){return None}
        let content=if evidence::stale(s,row)==Some(true){
            format!("파일 변경 여부 재확인 필요 · {}",turns::summary(indexed.lines().next().unwrap_or(""),token))
        }else{turns::summary(indexed,token)};
        (!content.is_empty()).then_some(content)
    };
    for (kind,row,prior) in ranked{
        let Some(mut body)=verified(row)else{continue};
        if let Some(old)=prior.and_then(verified){
            body=format!("현재 {} · 과거 {}",cut(&body,n/2),cut(&old,n/2));
        }
        out.push((format!("({kind} {})",&text(&row["id"])[..10]),cut(&body,n)));
    }
    let pack=omh::build_recall_pack(&out,480);
    let max=if pack["shouldFlush"]==true{160}else{400};
    let compact=pack["items"].as_array()?.iter().map(|v|format!("{} {}",text(&v["title"]),cut(text(&v["body"]),max)))
        .collect::<Vec<_>>().join("\n");
    let mut closet=omh::TieredMemory::new(&compact,"").closet;
    if let Some(id)=skills::relevant(s,query,agent,profile,token).first(){
        let hint=format!("(관련 스킬 ID 제안) {id}");
        closet=omh::truncate_utf8_chars(&closet,omh::CLOSET_MAX_CHARS-hint.chars().count()-1);
        closet=cut(&closet,639-hint.encode_utf16().count());
        if !closet.is_empty(){closet.push('\n')}
        closet.push_str(&hint);
    }
    auto::enabled(s,sid).then(||cut(&closet,640))
}
