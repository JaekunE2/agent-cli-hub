use super::*;
fn build<'a>(v:&'a V,data:&Input,edits:&V,publish:bool)->Option<(Stage<'a>,String)>{
    if !data.valid(edits){return None}
    let stage=Stage::new(workspace(v),publish)?;
    stage.call(&["read-tree",parent(v)])?;
    for (name,body) in edits.as_object()?{
        let path=format!("{}{name}",prefix(v));
        let sha=stage.blob(s(body))?;
        stage.call(&["update-index","--cacheinfo",data.modes.get(name)?,&sha,&path])?;
    }
    let tree=stage.call(&["write-tree"])?;
    let stamp=v["startedAt"].as_u64()?/1000;
    let owner=format!("Agent CLI Hub <candidate@localhost> {stamp} +0000");
    let object=format!("tree {}\nparent {}\nauthor {owner}\ncommitter {owner}\n\nApply selected project candidate\n",tree.trim(),parent(v));
    let oid=stage.candidate_commit(&object)?;
    stage.call(&["diff","--no-ext-diff","--no-textconv","--check",parent(v),&oid,"--"])?;
    Some((stage,oid))
}
pub(in crate::projects::compare) fn render(run:&V,data:&Input,edits:&V,publish:bool)->Checked<String>{
    build(run,data,edits,publish).map(|v|v.1).ok_or_else(bad)
}
pub(in crate::projects::compare) fn preview(run:&V,data:&Input,row:&V,token:&str)->Checked<V>{
    let (stage,oid)=build(run,data,&row["edits"],false).ok_or_else(bad)?;
    if row["commit"]!=oid{return Err(stale())}
    let body=stage.call(&["diff","--no-ext-diff","--no-textconv","--no-color",parent(run),&oid,"--"]).ok_or_else(bad)?;
    let body=crate::redaction::clean(&body,token);
    let limit=body.floor_char_boundary(128000.min(body.len()));
    Ok(json!({"diff":&body[..limit],"truncated":limit<body.len()}))
}
