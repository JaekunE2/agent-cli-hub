use super::*;
pub(super) async fn get(c:&Client,t:&V,n:usize)->Result<V>{
    let id=text(&t["id"]);
    if id.is_empty()||!id.bytes().all(|b|b.is_ascii_digit()){return Err("터미널 ID를 확인하세요.".into())}
    let mut path=format!("/api/term/read?id={id}&lines={}",(n*4+40).min(1000));
    if let Some(at)=t["startedAt"].as_u64(){path+=&format!("&expectedStartedAt={at}")}
    if let Some(s)=t["sessionId"].as_str().filter(|s|!s.is_empty()){path+=&format!("&expectedSessionId={}",encode(s))}
    let r=c.get(&path).await?;
    if ["id","sessionId","startedAt"].iter().any(|k|!t[*k].is_null()&&r.get(*k).is_some()&&r[*k]!=t[*k]){
        return Err("터미널이 변경되었습니다.".into())
    }
    Ok(r)
}
pub(super) fn lines(v:&V,n:usize)->Vec<&str>{
    let mut rows=Vec::new();
    for s in list(&v["lines"]).iter().map(|v|text(v).trim_end()){
        if !s.is_empty()||rows.last().is_some_and(|p|*p!=""){rows.push(s)}
    }
    if rows.last()==Some(&""){rows.pop();}
    rows.split_off(rows.len().saturating_sub(n))
}
pub(super) fn blocked(v:&V)->bool{
    if v["needsInput"]==true||!text(&v["startupBlock"]).is_empty(){return true}
    let recent=lines(v,12).join("\n").to_ascii_lowercase();
    ["trust this folder","do you trust","allow codex","sign in with chatgpt","do you want to proceed",
        "do you want to make this edit","do you want to create","do you want to allow","❯ 1. yes",
        "press enter to continue","update available"].iter().any(|p|recent.contains(p))
}
pub(super) fn show(a:&Args,t:&V,v:&V,n:usize)->Result<()>{
    let lines=lines(v,n);
    let target=json!({"id":t["id"],"label":label(t),"kind":"term","sessionId":t["sessionId"]});
    output(a,&json!({"lines":lines,"target":target,"status":v["status"]}),
        &format!("== {} · {}\n{}",label(t),text(&v["status"]),lines.join("\n")));
    Ok(())
}


