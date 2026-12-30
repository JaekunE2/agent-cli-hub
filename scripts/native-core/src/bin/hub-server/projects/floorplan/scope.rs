use super::*;
mod version;
mod session;
pub(super) struct Target{
    pub dir:PathBuf,pub display:String,pub title:String,pub rev:String,
    pub owner:V,pub _temp:Option<tempfile::TempDir>,
}
pub(super) fn select(q:&Params,b:&V,terms:&[V],write:bool)->Check<Target>{
    let id=q.get("id").map_or(s(&b["projectId"]),String::as_str);
    let p=if id.is_empty(){V::Null}else{existing(id).ok_or_else(missing)?};
    let ver=q.get("version").map_or(s(&b["version"]),String::as_str);
    let requested=q.get("cwd").map_or(s(&b["cwd"]),String::as_str);
    let (mut owner,session)=session::find(b,terms).unwrap_or_default();
    let cwd=if p.is_object(){s(&p["cwd"])}else if session.is_empty()&&!write{requested}else{&session};
    let root=files::absolute(cwd).map_err(|_|invalid())?;
    if root.parent().is_none()||!files::directory(&root).unwrap_or(false){return Err(invalid())}
    if root.to_str()!=Some(session.as_str())&&files::absolute(&session).ok().as_ref()!=Some(&root){
        owner=V::Null;
    }
    let title=if p.is_object(){s(&p["name"])}else{root.file_name().and_then(|v|v.to_str()).unwrap_or("Project")};
    let mut target=Target{display:root.to_string_lossy().into_owned(),title:title.to_owned(),dir:root,
        rev:String::new(),owner,_temp:None};
    if !ver.is_empty(){version::resolve(&mut target,&p,ver,write)?}
    if write&&!requested.is_empty()&&files::absolute(requested).ok().as_ref()!=Some(&target.dir){return Err(denied())}
    Ok(target)
}
