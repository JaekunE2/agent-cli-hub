use super::*;
pub(super) fn run(dir:&Path,b:&V,token:&str,links:&links::Links)->Output{
    let mut notes=vec![];
    let q=text(&b["query"]).trim().to_lowercase();
    let (sid,group)=(text(&b["sessionId"]),text(&b["group"]));
    let single=b["action"]!="list";
    let ids=if single{
        let id=text(&b["id"]);
        if !ID.is_match(id){return Err(MISSING.into())}
        vec![id.to_owned()]
    }else{
        let mut rows=fs::read_dir(dir).map_err(|_|BAD)?.filter_map(|e|e.ok()?.file_name().into_string().ok())
            .filter(|s|ID.is_match(s)).collect::<Vec<_>>();
        rows.sort_unstable_by(|a,b|b.cmp(a));
        rows
    };
    for id in ids{
        let path=dir.join(&id);
        let Ok(Some(bytes))=files::read(&path,65536)else{continue};
        let Ok(raw)=std::str::from_utf8(&bytes)else{continue};
        let masked=clean(raw,token);
        let (body,session,g)=links.parse(&masked);
        if (!sid.is_empty()&&sid!=session)||(!group.is_empty()&&group!=g){continue}
        if b["action"]=="remove"{
            let bin=dir.with_file_name(".trash");
            files::ensure(&bin)?;
            let key=dir.file_name().and_then(|s|s.to_str()).ok_or(BAD)?;
            let trash=bin.join(format!("{key}-{}-{id}",uuid()?));
            if trash.try_exists().map_err(|_|BAD)?{return Err(BAD.into())}
            fs::rename(path,trash).map_err(|_|BAD)?;
            recall::changed(dir,&id,None);
            return Ok(json!({"removed":true}))
        }
        if single{return Ok(json!({"text":body}))}
        if !q.is_empty()&&!body.to_lowercase().contains(&q){continue}
        let (title,content)=body.split_once('\n').unwrap_or((body,""));
        let preview=if b["forRecall"]==true{cut(content.trim(),850)}else{cut(content.replace('\n'," ").trim(),90)};
        notes.push(json!({"id":id,"group":g,"session":session,"refs":links::parse::refs(body),
            "title":cut(title.strip_prefix("# ").unwrap_or(title),120),"preview":preview}));
        if notes.len()==30{break}
    }
    if single{return Err(MISSING.into())}
    Ok(json!({"notes":notes,"groups":links.groups}))
}
