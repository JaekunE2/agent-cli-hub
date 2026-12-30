use super::*;
mod comments;
pub(super) use comments::note;
fn allowed(opt:&V,item:&V)->bool{
    opt["authors"]=="all"||matches!(text(&item["author_association"]),"OWNER"|"MEMBER"|"COLLABORATOR")
}
fn label(v:&V)->String{
    text(if v.is_string(){v}else{&v["name"]}).to_lowercase()
}
fn classify(labels:&[String])->&'static str{
    for (kind,words) in [("bug",["bug","버그","오류"]),("connection",["connect","연결","network"]),("feature",["enhancement","feature","기능"])]{
        if labels.iter().any(|s|words.iter().any(|w|s.contains(*w))){return kind}
    }
    "other"
}
fn find<'a>(db:&'a mut V,opt:&V,n:u64)->Option<&'a mut V>{
    db["items"].as_array_mut()?.iter_mut().find(|it|it["gh"]["repo"]==opt["repo"]&&it["gh"]["number"]==n)
}
pub(super) fn issue(db:&mut V,cfg:&V,opt:&V,v:&V)->Result<Option<V>>{
    if !v["pull_request"].is_null(){return Ok(None)}
    let n=v["number"].as_u64().filter(|n|*n>0).ok_or(ERROR)?;
    if let Some(it)=find(db,opt,n){return comments::state(it,v)}
    if v["state"]!="open"||!allowed(opt,v){return Ok(None)}
    let labels=rows(&v["labels"]).iter().map(label).collect::<Vec<_>>();
    let required=text(&opt["label"]).to_lowercase();
    if !required.is_empty()&&!labels.contains(&required){return Ok(None)}
    let repo=text(&opt["repo"]);
    let url=format!("https://github.com/{repo}/issues/{n}");
    let by=clean(&v["user"]["login"],80);
    let data=if text(&v["body"]).trim().is_empty(){&v["title"]}else{&v["body"]};
    let title=clean(&v["title"],140);
    let body=format!("{}\n\n(GitHub {repo}#{n} · @{by} · {url})",clean(data,limit(cfg)));
    let row=record::add(db,&json!({"type":classify(&labels),"title":title,"text":body,
        "source":format!("github#{n} @{by}")}),cfg)?;
    let added=db["items"].as_array_mut().and_then(|rows|rows.last_mut()).ok_or(IO)?;
    added["gh"]=json!({"repo":repo,"number":n,"url":url,"by":by,"state":"open"});
    Ok(Some(row["id"].clone()))
}
