use super::*;
pub(super) fn history(doc:&Doc,id:&str)->Result<V>{
    let mut versions=vec![];
    if id=="home"||doc.get(id).is_some(){
        for v in doc.rows("wikiVersions").iter().filter(|p|p["id"]==id){
            versions.push(doc.full(v)?)
        }
    }
    Ok(json!({"versions":versions}))
}
fn linked(doc:&Doc,home:&V,p:&V)->Result<V>{
    let name=text(&p["title"]).to_lowercase();
    let mut refs=vec![];
    for row in std::iter::once(home).chain(doc.rows("wiki")){
        if row["id"]==p["id"]{continue}
        let derived;
        let links=if row["links"].is_array(){&row["links"]}else{
            derived=blocks::links(&doc.content(row)?);
            &derived
        };
        if list(links).iter().any(|v|v==&name){refs.push(&row["id"])}
    }
    let mut out=doc.full(p)?;
    out["refs"]=json!(refs);
    Ok(out)
}
pub(super) fn read(doc:&Doc,q:&Params,selected:&str)->Result<V>{
    let view=value(q,"view");
    let home=doc.home();
    let rows=std::iter::once(&home).chain(doc.rows("wiki"));
    if view=="search"{
        let needle=value(q,"q").trim().to_lowercase();
        let mut hits=vec![];
        if !needle.is_empty(){
            for p in rows{
                if doc.content(p)?.to_lowercase().contains(&needle){hits.push(&p["id"])}
            }
        }
        return Ok(json!({"ok":true,"matches":hits}))
    }
    if view=="page"{
        let current=rows.into_iter().find(|p|p["id"]==value(q,"page")).ok_or(MISSING)?;
        return Ok(json!({"ok":true,"page":linked(doc,&home,current)?}))
    }
    let mut pages=vec![];
    for p in rows{
        pages.push(if view!="index"{doc.full(p)?}
            else if p["id"]==selected{linked(doc,&home,p)?}
            else{
                let mut row=json!({});
                for k in ["id","title","format","parent","updatedAt"]{
                    if let Some(v)=p.get(k){row[k]=v.clone()}
                }
                row
            });
    }
    let trash=doc.rows("wikiTrash").iter().map(|p|json!({"id":p["id"],"title":p["title"],
        "deletedAt":p["deletedAt"]})).collect::<Vec<_>>();
    let mut seen=HashSet::new();
    let ids=doc.rows("wikiVersions").iter().map(|p|text(&p["id"])).filter(|id|seen.insert(*id)).collect::<Vec<_>>();
    Ok(json!({"ok":true,"selected":selected,"pages":pages,"trash":trash,"historyIds":ids}))
}
