use super::*;
mod register;
pub(super) use register::{register,search};
const KEYS:&str="sessionId projectId termId taskId agent role";
pub(super) fn load(p:&V,all:&[V],d:&V,terms:&[V])->Result<Vec<V>>{
    let id=text(&p["id"]);
    let mut denied=all.iter().filter(|a|a["id"]!=id).flat_map(|a|rows(&a["sessionIds"]).iter().map(text)).collect::<HashSet<_>>();
    for (key,row) in d.as_object().ok_or_else(storage)?{
        if key!=id{for v in rows(&row["members"]){denied.insert(text(&v["sessionId"]));}}
    }
    let mut people=vec![];
    for v in rows(&p["sessionIds"]){
        let sid=text(v);
        if !valid(sid)||denied.contains(sid){continue}
        let prev=rows(&d[id]["members"]).iter().find(|v|v["sessionId"]==sid).unwrap_or(&V::Null);
        let run=rows(&p["sessionRuns"]).iter().find(|v|v["sessionId"]==sid).unwrap_or(&V::Null);
        let term=terms.iter().find(|u|u["sessionId"]==sid&&u["exited"].is_null()&&
            rows(&p["termIds"]).contains(&u["id"])&&u["projectTask"]["projectId"]==id).unwrap_or(&V::Null);
        let mut m=view::pick(prev,"registeredAt updatedAt");
        for k in ["role","agent","taskId","termId"]{
            let default=match k{"role"=>"worker","agent"=>text(&p["agent"]),"termId"=>text(&term["id"]),_=>""};
            m[k]=json!([prev,run,&term["projectTask"],term].iter().map(|r|text(&r[k])).find(|s|!s.is_empty()).unwrap_or(default));
        }
        m["projectId"]=json!(id);
        m["sessionId"]=json!(sid);
        m["capabilities"]=json!({"autoDeliver":prev["capabilities"]["autoDeliver"]!=false,
            "inbox":prev["capabilities"]["inbox"]!=false});
        let task=rows(&p["tasks"]).iter().find(|t|t["id"]==m["taskId"]).unwrap_or(&V::Null);
        m["writePaths"]=if prev["writePaths"].is_array(){prev["writePaths"].clone()}else{json!(rows(&task["writePaths"]))};
        people.push(m);
    }
    Ok(people)
}
pub(super) fn card(m:&V)->V{view::pick(m,KEYS)}
