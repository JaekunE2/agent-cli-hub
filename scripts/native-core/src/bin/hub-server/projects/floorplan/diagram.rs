use super::*;
mod graph;
mod matrix;
mod document;
mod store;
pub(super) use store::fetch;
fn escape(raw:&str)->String{
    raw.replace('&',"&amp;").replace('<',"&lt;").replace('>',"&gt;").replace('"',"&quot;").replace('\'',"&#39;")
}
fn label(en:bool)->&'static str{if en{"Architecture overview"}else{"아키텍처 개요"}}
pub(super) fn create(target:&scope::Target,locale:&str,token:&str)->Check<V>{
    let mut entries=vec![];
    let fp=scan::build(target,true,token,|node,body|entries.push(store::snapshot(node,body,token)))?;
    if rows(&fp["nodes"]).is_empty(){return Err(error(StatusCode::BAD_REQUEST,"다이어그램으로 만들 코드가 없습니다."))}
    let graph=graph::Graph::new(&fp,locale=="en");
    let title=escape(&clean(&target.title,token));
    let svg=matrix::draw(&graph,&title);
    let html=document::make(&graph,&title,&svg,target,fp["scannedAt"].as_i64().unwrap_or_default());
    let artifact=store::save(&entries,&html,&svg)?;
    Ok(json!({"ok":true,"artifact":artifact}))
}
