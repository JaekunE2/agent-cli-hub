use super::*;
use crate::history::{catalog,files::{self,Source},gemini};
mod eligible;
pub(crate) mod api;
const FILE:&str="data/session-archive.json";
const AGE:u64=14*24*3600*1000;
pub(super) fn valid(id:&str)->bool{files::valid(id)||gemini::valid(id)}
pub(super) fn active(terms:&[V],id:&str)->bool{
    terms.iter().any(|t|t["exited"].is_null()&&(t["sessionId"]==id||t["windowParent"]["sessionId"]==id))
}
fn time(src:&Source)->u64{src.mtime.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64}
fn ready(src:&Source,terms:&[V],p:&policy::Policy)->bool{
    let t=time(src);
    t>0&&now().saturating_sub(t)>=AGE&&!active(terms,&src.id)&&!p.hidden.contains(&src.id)&&eligible::check(src)
}
pub(super) fn list_archive(terms:&[V],remote:bool)->Result<V>{
    let saved=policy::archived().ok_or(IO)?;
    let p=policy::read().ok_or(IO)?;
    let all=catalog::list(false).ok_or(IO)?;
    let mut sessions=vec![];
    let mut count=0;
    for src in all.files.iter(){
        if !saved.contains(&src.id){
            if ready(src,terms,&p){count+=1}
        }else if !p.hidden.contains(&src.id){
            let Some(info)=catalog::preview(src)else{continue};
            let mut row=json!({"sessionId":src.id,"title":p.title(&src.id,&info),
                "agent":src.agent,"mtime":time(src)});
            if !remote{row["cwd"]=json!(info.cwd)}
            sessions.push(row);
        }
    }
    Ok(json!({"sessions":sessions,"eligibleCount":count}))
}
pub(super) fn select(b:&V,terms:&[V])->Result<Vec<Source>>{
    let id=text(&b["id"]);
    let p=policy::read().ok_or(IO)?;
    match text(&b["action"]){
        "restore" if valid(id)=>Ok(vec![]),
        "archive" if valid(id)&&!active(terms,id)&&!p.hidden.contains(id)=>{
            let src=catalog::current(id).ok_or(INVALID)?;
            src.file().ok_or(IO)?;
            Ok(vec![src])
        }
        "bulk"=>{
            let saved=policy::archived().ok_or(IO)?;
            Ok(catalog::list(false).ok_or(IO)?.files.iter()
                .filter(|s|!saved.contains(&s.id)&&ready(s,terms,&p)).cloned().collect())
        }
        _=>Err((Code::BAD_REQUEST,"실행 중이거나 유효하지 않은 대화입니다."))
    }
}
