use super::*;

pub(super) async fn resolve(h:&Hub,b:&V,cfg:&V,row:&V)->Result<V>{
    let requested=text(&b["to"]);
    let id=if !requested.is_empty(){
        requested.strip_prefix("t:").filter(|s|!s.is_empty()&&s.len()<=18&&
            s.bytes().all(|c|c.is_ascii_digit())).ok_or(BAD)?.to_owned()
    }else{
        let agent=[&b["agent"],&cfg["agent"]].into_iter().map(text).find(|s|!s.is_empty()).unwrap_or("claude");
        if !matches!(agent,"codex"|"claude"){return Err(BAD)}
        let root=std::env::current_dir().map_err(|_|IO)?;
        let default=root.parent().and_then(|p|p.to_str()).ok_or(IO)?;
        let cwd=[&b["cwd"],&cfg["cwd"]].into_iter().map(text).find(|s|!s.is_empty()).unwrap_or(default);
        let title=format!("{} {}",text(&row["id"]),clean(&row["title"],54));
        let request=json!({"kind":agent,"cwd":cwd,"skipPermissions":false,"title":title,"launchId":uuid()?});
        let (code,Json(out))=crate::launch::run(h.clone(),request,true,false,false).await;
        if !code.is_success(){return Err((code,"요청에 사용할 세션을 열지 못했습니다."))}
        out["id"].as_str().ok_or(CONFLICT)?.to_owned()
    };
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|IO)?;
    let t=terms.into_iter().find(|t|t["id"]==id).ok_or(UNKNOWN)?;
    if !matches!(text(&t["agent"]),"codex"|"claude")||t["operator"]==true||
        t["restoring"]==true||t["hibernation"]==true||!t["exited"].is_null()||!t["startedAt"].is_number(){
        return Err(DENIED)
    }
    Ok(t)
}
