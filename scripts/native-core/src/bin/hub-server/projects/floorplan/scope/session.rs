use super::*;
pub(super) fn find(b:&V,terms:&[V])->Option<(V,String)>{
    let sid=s(&b["sessionId"]);
    let term=match b["termId"].as_u64(){
        Some(n)=>n.to_string(),None=>s(&b["termId"]).to_owned()
    };
    let term=if term.is_empty(){sid.strip_prefix("term:").unwrap_or("")}else{&term};
    if !term.is_empty(){
        let mut candidates=terms.iter().filter(|t|t["id"]==term&&t["exited"].is_null());
        let t=candidates.next()?;
        let session=s(&t["sessionId"]);
        if candidates.next().is_some()||!t["startedAt"].is_number()||t["retiring"]==true||
            !t["remoteRun"].is_null()&&t["remoteRun"]!=false||
            !sid.is_empty()&&sid!=session&&sid!=format!("term:{term}")||
            !session.is_empty()&&crate::history::policy::read()?.hidden.contains(session){return None}
        return Some((view::pick(t,"id startedAt sessionId"),t["cwd"].as_str()?.to_owned()))
    }
    if sid.is_empty(){return None}
    let (_,cwd)=crate::history::resume_source(sid)?;
    Some((json!({"sessionId":sid}),cwd))
}
