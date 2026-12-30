use super::*;
const SWITCHED:&str="프로젝트나 원격 저장소가 변경됐습니다. 감시 대상을 다시 확인하세요.";
fn binding(event:&str,project:&str,cwd:&str,s:&Site,owner:&[String])->String{
    let scope=json!([event,project,cwd,s.base,owner]);
    crate::schedule::storage::digest(scope.to_string().as_bytes())
}
pub(super) fn resolve(t:&V)->Fetch<(String,Site)>{
    let (event,id)=(text(&t["event"]),text(&t["target"]));
    if !matches!(event,"issues"|"mrs")||id.is_empty(){return Err(SWITCHED)}
    let list=crate::projects::snapshot().ok_or(SWITCHED)?;
    let p=list.iter().find(|p|p["id"]==id&&p["archivedAt"].as_u64().unwrap_or(0)==0).ok_or(SWITCHED)?;
    let dir=files::absolute(text(&p["cwd"])).map_err(|_|SWITCHED)?;
    if !files::directory(&dir).unwrap_or(false){return Err(SWITCHED)}
    let cwd=dir.to_str().ok_or(SWITCHED)?;
    let site=site::origin(cwd,false).ok_or(SWITCHED)?;
    if !site.lab&&event=="mrs"{return Err("GitLab 프로젝트를 선택하세요.")}
    let owner=["USERPROFILE","HOME","USERDOMAIN","USERNAME","USER","GH_CONFIG_DIR"].map(|k|std::env::var(k).unwrap_or_default());
    Ok((binding(event,id,cwd,&site,&owner),site))
}
pub(crate) fn forge_scope(t:&V)->Fetch<String>{resolve(t).map(|(k,_)|k)}

#[test]
fn binds_origin_account_and_folder(){
    let a=site::parse("https://gitlab.com/team/a","gitlab.com").unwrap();
    let b=site::parse("https://gitlab.com/team/b","gitlab.com").unwrap();
    let key=|p,d,s:&Site,u:&str|binding("issues",p,d,s,&[u.into()]);
    let first=key("p","one",&a,"me");
    for other in [key("p","one",&a,"other"),key("q","one",&a,"me"),
        key("p","one",&b,"me"),key("p","two",&a,"me")]{
        assert_ne!(first,other)
    }
}
