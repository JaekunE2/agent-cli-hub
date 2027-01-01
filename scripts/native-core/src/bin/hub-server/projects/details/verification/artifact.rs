use super::*;
use crate::store::artifacts;
mod page;
mod versions;
pub(crate) use versions::describe;
pub(crate) use page::Runs;

fn changed()->Reply{error(StatusCode::CONFLICT,"응답이나 산출물이 바뀌었습니다. 다시 검사하세요.")}
fn invalid_input()->Reply{error(StatusCode::BAD_REQUEST,"검증 기록 정보를 확인하세요.")}

fn save(b:&V,remote:bool)->ResultRun<V>{
    let sid=text(&b["sid"]);
    let at=b["at"].as_u64().filter(|&i|i<=9_007_199_254_740_991).ok_or_else(invalid_input)?;
    if !crate::history::files::valid(sid)||!b["path"].is_string()||!b["version"].is_string()||
        b.get("previousId").is_some_and(|v|text(v).is_empty())||b["stamp"].is_null(){return Err(invalid_input())}
    let mut row=evidence::parse(b).ok_or_else(invalid_input)?;
    let q=Params::from([("id".into(),sid.to_owned()),("at".into(),at.to_string())]);
    let doc=crate::history::transcript::read(&q,false).ok_or_else(changed)?;
    let index=at.checked_sub(doc["base"].as_u64().ok_or_else(changed)?).ok_or_else(changed)?;
    let msg=&doc["messages"][index as usize];
    if msg["role"]!="assistant"||msg["ts"]!=b["stamp"]{return Err(changed())}
    let (path,digest,origin)=artifacts::verified(b,remote,msg).ok_or_else(changed)?;
    if let Some(id)=origin{row["generationRunId"]=id.into()}
    row["contentSha256"]=digest.into();
    for k in ["sid","at","stamp","kind","version"]{row[k]=b[k].clone()}
    row["path"]=json!(path);
    if evidence::thumbnail(&b["thumbnail"]){row["thumbnail"]=b["thumbnail"].clone()}
    let mut saved=history::record(row,b.get("previousId"))?;
    versions::mark(&mut saved,true);
    if remote{
        saved["path"]=b["path"].clone();
        if let Some(obj)=saved.as_object_mut(){obj.remove("generationRunId");}
    }
    Ok(json!({"run":saved}))
}
pub(crate) async fn submit(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return error(StatusCode::FORBIDDEN,"허브 접속을 확인하세요.")}
    run(h,b,false).await
}
pub(crate) async fn run(h:Hub,b:V,remote:bool)->Reply{
    tokio::task::spawn_blocking(move||match save(&b,remote){
        Ok(out)=>{
            crate::events::publish(&h.bus,"overview",&json!({}));
            (StatusCode::OK,Json(out))
        },
        Err(e)=>e
    }).await.unwrap_or_else(|_|failed())
}
