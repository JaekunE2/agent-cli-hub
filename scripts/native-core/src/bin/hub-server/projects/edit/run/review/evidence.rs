use super::*;
pub(super) mod sources;
pub(super) mod checks;
use crate::schedule::storage::digest;
pub(super) struct Evidence{
    pub items:Vec<V>,
    pub stamp:V,
    pub context:V,
    pub files:V,
}
pub(super) fn tag(input:&str)->Option<&str>{
    let (name,note)=input.strip_prefix('[')?.split_once(']')?;
    (note.starts_with(char::is_whitespace)&&!note.trim().is_empty()).then_some(name)
}
pub(super) fn basis(p:&V,t:&V)->V{
    let input=rows(&p["tasks"]).iter().filter(|r|r["stage"]=="done"&&
        (r["parentId"]==t["id"]&&r["autoExclude"]!=true||
        ["after","prerequisites"].iter().any(|k|rows(&t[*k]).contains(&r["id"]))))
        .map(|r|json!([r["id"],r["title"],r["lastRun"]["startedAt"],r["lastOutput"],r["reviewNote"]])).collect::<Vec<_>>();
    json!({"name":p["name"],"goal":p["goal"],"version":t["version"],"title":t["title"],"detail":t["detail"],
        "checks":t["checks"],"scope":t["writePaths"],"taskOutput":t["lastOutput"],"inputs":input})
}
pub(super) fn collect(p:&V,t:&V,target:&V,force:bool,token:&str)->Option<Evidence>{
    baseline::review(p,t)?;
    let root=writer::folder(p,t)?;
    let stamp=approved::capture(root.to_str()?,std::slice::from_ref(t))?;
    let mut context=basis(p,t);
    context["behavior"]=checks::gate(p,t)?;
    let prefix=digest(json!([1,p["id"],t["id"],target,t["startBase"],stamp,context]).to_string().as_bytes());
    let files=sources::read(t,&root,token);
    let mut items=vec![];
    for (i,check) in rows(&t["checks"]).iter().enumerate(){
        let mut row=json!({"id":i+1,"text":check});
        if let Some(key)=tag(text(check)).filter(|s|rows(&t["writePaths"]).iter().any(|v|text(v)==*s)){
            if !files[key].is_string(){return None}
            row["file"]=json!(key);
            let hash=digest(format!("{prefix}{key}{check}").as_bytes());
            row["fingerprint"]=json!(hash);
            if !force&&!text(&stamp["head"]).is_empty(){
                if let Some(old)=rows(&t["checkProof"]).iter().find(|r|r["id"]==row["id"]&&
                    r["fingerprint"]==hash&&!text(&r["reason"]).is_empty()){
                    row["verdict"]=json!("APPROVE");
                    row["reused"]=json!(true);
                    row["reusable"]=json!(true);
                    row["reason"]=old["reason"].clone();
                }
            }
        }
        items.push(row)
    }
    Some(Evidence{context,stamp,items,files})
}
