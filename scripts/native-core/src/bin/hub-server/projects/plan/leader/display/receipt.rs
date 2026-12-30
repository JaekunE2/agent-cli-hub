use super::*;
pub(super) fn cards(p:&V,t:&V)->Vec<V>{
    rows(&p["tasks"]).iter().filter(|r|rows(&t["taskIds"]).contains(&r["id"])).map(|r|{
        let mut v=view::pick(r,"id title stage reviewStatus reviewPaused");
        for k in ["checks","writePaths","after"]{if r[k].is_array(){v[k]=r[k].clone()}}
        if let Some(commit)=r["mergeCommit"].as_str(){v["commit"]=json!(commit.chars().take(10).collect::<String>())}
        status::apply(p,r,&mut v);
        let checks=r["reviewRun"]["verification"].get("items").unwrap_or(&r["checkResults"]);
        if checks.is_array(){v["checkResults"]=V::Array(rows(checks).iter().map(|i|
            view::pick(i,"id verdict reason startedAt")).collect())}
        v
    }).collect()
}
pub(in crate::projects) fn get(p:&V,history:&[V],id:&str,version:&str)->V{
    let Some(t)=history.iter().rev().find(|v|text(&v["version"])==version&&(id.is_empty()||v["id"]==id))else{
        return if id.is_empty(){V::Null}else{json!({"id":id,"state":"unknown"})}
    };
    let list=rows(&p["tasks"]).iter().filter(|r|rows(&t["taskIds"]).contains(&r["id"])).collect::<Vec<_>>();
    let phase=|r:&&V|rows(&r["timeline"]).last().map(|v|text(&v["phase"]).to_owned()).unwrap_or_default();
    let state=match text(&t["state"]){
        "planning" if active(p).as_deref()==t["id"].as_str()=>"accepted",
        "planning"=>"interrupted",
        s@("failed"|"discarded"|"interrupted")=>s,
        _ if t["blueprint"].is_object()=>"approval",
        _ if t["dispatchError"].is_string()||list.iter().any(|r|crate::projects::attention::waiting(r))=>"attention",
        _ if list.is_empty()=>"answered",
        _ if list.iter().all(|r|r["stage"]=="done")=>"done",
        _ if list.iter().any(|r|matches!(phase(r).as_str(),"writing"|"received"|"review"|"merge"))=>"responding",
        _ if list.iter().any(|r|phase(r)=="delivered")=>"delivered",
        _=>"queued"
    };
    json!({"id":t["id"],"state":state,"at":t["at"]})
}
