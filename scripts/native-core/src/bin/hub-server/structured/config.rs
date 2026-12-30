use super::*;
mod fork;
pub(super) mod paths;
mod switch;
pub use switch::configure;
pub use fork::branch;
const FOLDER: Fail = (Code::BAD_REQUEST,"로컬 LLM이 작업할 폴더의 절대 경로를 확인하세요.");

pub fn folder(v: &V) -> Result<String> {
    let s = text(v).trim();
    if s.len() > 4096 {return Err(FOLDER)}
    let root = crate::library::files::absolute(s).map_err(|_| FOLDER)?;
    if root.components().any(|c|matches!(c,std::path::Component::Normal(n)
        if !n.to_str().is_some_and(paths::valid))){return Err(FOLDER)}
    if root.parent().is_none() || !crate::library::files::directory(&root).map_err(|_| FOLDER)? {return Err(FOLDER)}
    Ok(root.to_str().ok_or(FOLDER)?.to_owned())
}

pub fn edit_scope(doc:&V,server:&V)->Option<String>{
    if doc["agent"]!="local" || !doc["projectServer"].is_null() ||
        !notice::ordinary(doc,&json!({"role":"user"})){return None}
    let url=network::base(text(&server["url"]),true).ok()?;
    if !matches!(reqwest::Url::parse(&url).ok()?.host_str()?, "localhost"|"127.0.0.1"|"[::1]"){return None}
    let scope=json!([doc["id"],doc["cwd"],doc["account"],server["id"],url,server["protocol"]]);
    Some(crate::schedule::storage::digest(scope.to_string().as_bytes()))
}

pub fn bind(doc: &mut V,b: &V) -> Result<()> {
    if doc["agent"]!="local" {return cli::bind(doc,b)}
    if b.get("agent").is_some_and(|s|s!="local") { return Err(UNSUPPORTED) }
    if !b["fullFolderAccess"].is_null() && b["fullFolderAccess"] != false {
        return Err(bad("전체 폴더 접근은 지원하지 않습니다. 작업 폴더를 선택하세요."))
    }
    if let Some(values) = b.get("workspaceDirs") {
        doc["workspaceDirs"] = json!(paths::additional(doc,values)?);
    }
    let id = b.get("serverId").map_or("default",text);
    let model = text(&b["account"]);
    let servers=registry::servers()?;
    let Some(server)=servers.iter().find(|s|s["id"]==id)
        .filter(|s|!model.is_empty()&&rows(&s["models"]).iter().any(|m|m==model)) else{
        return Err(bad("서버와 모델을 확인하세요."))
    };
    doc["serverId"] = json!(id);
    doc["account"] = json!(model);
    doc["effort"] = json!(b.get("effort").map_or("auto",text));
    doc["fullFolderAccess"] = json!(false);
    for (key,flag) in [("editScope","allowFileChanges"),("commandScope","allowHostCommands")]{
        doc[key]=if b[flag]==true {json!(edit_scope(doc,server).ok_or(cli::DENIED)?)}else{V::Null};
    }
    Ok(())
}

pub fn new(b: &V) -> Result<V> {
    if b["agent"] != "local" && !cli::supports(text(&b["agent"])) {return Err(UNSUPPORTED)}
    let group = b.get("group").map_or("",text);
    if b.get("group").is_some_and(|v| !v.is_string()) || group.encode_utf16().count() > 200 {
        return Err(bad("세션 그룹을 확인하세요."))
    }
    let cwd = if b["agent"]!="local" && text(&b["cwd"]).is_empty() {
        std::env::current_dir().map_err(|_| IO)?.to_string_lossy().into_owned()
    } else {folder(&b["cwd"])?};
    let mut doc = json!({"id":format!("chat-{}",uuid()?),"cwd":cwd,"agent":b["agent"],
        "group":group,"title":"","messages":[],"status":"idle","updatedAt":now()});
    bind(&mut doc,b)?;
    Ok(doc)
}

pub fn create(b:&V)->Result<V>{
    let mut doc=new(b)?;
    disk::save_new(&doc)?;
    if crate::sessions::assign_chat(text(&doc["id"]),text(&doc["group"])).is_err(){doc["groupError"]=json!(IO.1)}
    Ok(doc)
}
