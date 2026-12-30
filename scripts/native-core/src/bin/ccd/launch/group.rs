use super::*;
pub(super) async fn find(c:&Client,a:&Args)->Result<Option<String>>{
    if !a.has("group"){return Ok(None)}
    if a.has("resume"){return Err("--group은 새 세션에만 지정할 수 있습니다.".into())}
    let name=a.need("group")?;
    let r=c.get("/api/session-groups").await?;
    let mut groups=list(&r["sessionGroups"]["groups"]).iter().filter(|g|g["id"]==name||g["name"]==name);
    let id=groups.next().and_then(|g|g["id"].as_str()).ok_or("세션 그룹을 찾을 수 없습니다.")?;
    if groups.next().is_some(){return Err("같은 이름의 그룹이 있습니다. ID를 입력하세요.".into())}
    Ok(Some(id.into()))
}
pub(super) async fn assign(c:&Client,t:&mut V,id:&str,g:&str){
    let mut keys=vec![format!("term:{id}")];
    if let Some(sid)=t["sessionId"].as_str().filter(|_|t["existing"]!=true){keys.push(format!("sid:{sid}"))}
    let body=json!({"action":"assign","keys":keys,"groupId":g});
    if c.post("/api/session-groups",body).await.is_err(){
        t["groupWarning"]=json!("터미널은 열렸지만 그룹을 지정하지 못했습니다. 새 창을 다시 열지 마세요.")
    }
}
