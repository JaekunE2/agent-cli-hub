use super::*;
use std::{path::{Path,PathBuf},collections::{HashMap,BTreeMap,HashSet}};
use crate::{library::files,history};
mod scan;
const INVALID:Fail=(Code::BAD_REQUEST,"CLI와 세션을 확인하세요.");

pub(crate) async fn slash(h:crate::Hub,q:HashMap<String,String>)->Reply {
    let agent=q.get("agent").cloned().unwrap_or_default();
    let sid=q.get("sid").cloned().unwrap_or_default();
    let tid=q.get("termId").cloned().unwrap_or_default();
    if !matches!(agent.as_str(),"claude"|"agy"|"codex") || !tid.bytes().all(|b|b.is_ascii_digit()) ||
        !sid.is_empty() && !history::files::valid(&sid){
        return (INVALID.0,Json(json!({"error":INVALID.1})))
    }
    let cwd=if tid.is_empty(){None}else{
        h.host.display(&h.auth.token).await.ok().and_then(|(terms,_)|terms.into_iter()
            .find(|t|t["agent"]==agent && t["id"].to_string().trim_matches('"')==tid &&
                (sid.is_empty() || t["sessionId"]==sid))
            .and_then(|t|t["cwd"].as_str().map(PathBuf::from)))
    };
    let result=tokio::task::spawn_blocking(move||{
        let cwd=cwd.or_else(||history::resume_source(&sid).filter(|(a,_)|*a==agent).map(|(_,s)|PathBuf::from(s)));
        let mut list=scan::run(&agent,cwd.as_deref())?;
        let data=handle(None)?;
        for row in data["snippets"].as_array().into_iter().flatten(){
            let title=row["title"].as_str().filter(|s|!s.is_empty())
                .unwrap_or_else(||row["prompt"].as_str().unwrap_or_default());
            list.push(json!({"command":format!("/{}",row["name"].as_str().unwrap_or_default()),
                "description":title.chars().take(60).collect::<String>(),
                "snippet":row["prompt"],"takesArgs":false,"customSnippet":true}));
        }
        Ok(json!({"commands":list}))
    }).await.unwrap_or(Err(IO));
    match result{Ok(v)=>(Code::OK,Json(v)),Err((c,e))=>(c,Json(json!({"error":e})))}
}
