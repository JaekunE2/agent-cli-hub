use super::*;
use crate::library::files;
use std::path::Path;
#[path="../../ccd/llm/store/tools/signature.rs"]
mod signature;
const DENIED:Fail=(Code::FORBIDDEN,"허브 PC에서만 확인할 수 있습니다.");

fn entry(dir:&Path,name:&str,budget:&mut usize)->Option<V>{
    if !signature::allowed(name)||!files::directory(dir).ok()?{return None}
    let mut read=|file:&str,max:usize|{
        let bytes=files::read(&dir.join(file),max.min(*budget)).ok()??;
        *budget-=bytes.len();
        Some(bytes)
    };
    let meta:V=serde_json::from_slice(&read("tool.json",256*1024)?).ok()?;
    let src=read(signature::source(&meta,name)?,1024*1024)?;
    let hash=signature::hash(&meta,std::str::from_utf8(&src).ok()?);
    Some(json!({"name":name,"language":meta["language"],"approved":signature::approved(&meta,&hash)}))
}

fn load()->Result<V>{
    let root=std::env::current_dir().map_err(|_|IO)?.join("llm-tools");
    let mut items=vec![];
    let mut truncated=false;
    let mut budget=8*1024*1024;
    if files::directory(&root).map_err(|_|IO)?{
        for (i,r) in std::fs::read_dir(&root).map_err(|_|IO)?.enumerate(){
            if i>=64||budget==0{truncated=true;break}
            let row=r.map_err(|_|IO)?;
            if let Some(info)=entry(&row.path(),&row.file_name().to_string_lossy(),&mut budget){
                items.push(info)
            }
        }
    }
    items.sort_by(|a,b|text(&a["name"]).cmp(text(&b["name"])));
    Ok(json!({"tools":items,"truncated":truncated}))
}
pub(super) async fn list(h:HeaderMap)->Reply{
    let result=if h.contains_key("host")&&crate::sessions::local(&h){
        tokio::task::spawn_blocking(load).await.unwrap_or(Err(IO))
    }else{Err(DENIED)};
    match result{
        Ok(v)=>(Code::OK,Json(v)),
        Err((code,msg))=>(code,Json(json!({"error":msg}))),
    }
}
