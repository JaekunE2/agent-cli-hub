use super::*;

pub(super) struct Plan{
    pub items:Vec<(PathBuf,String)>,
    pub result:V,
}

pub(super) fn prepare(hub:&Path,store:&V,app:&V,q:&Params)->Result<Plan,Fail>{
    let flag=|name:&str|q.get(name).is_some_and(|s|matches!(s.as_str(),"true"|"1"));
    let id=text(&app["id"]);
    let mut items=Vec::new();
    let purge=flag("purgeOutputs");
    let installed=!app["storeSource"].is_null();
    let package=if installed{Some(owned::package(hub,app,flag("force"))?)}else{None};
    if purge{
        for (i,file) in outputs::purge_paths(store,app)?.into_iter().enumerate(){
            items.push((file,format!("output-{i}")));
        }
    }
    let mut archived=None;
    if let Some(package)=package{
        owned::unshared(store,app,&package)?;
        if let Some((_,plugin_id))=plugin::plugin(app)?{
            let root=hub.join("local/plugins").join(&plugin_id);
            if !plugin::owned(&root,id){return Err(conflict())}
            owned::unshared(store,app,&root)?;
            if flag("purgeData"){
                let data=hub.join("data/plugins").join(&plugin_id);
                if files::directory(&data).map_err(|_|conflict())?{
                    owned::unshared(store,app,&data)?;
                    items.push((data,"data".into()));
                }
            }
            archived=Some(plugin_id);
            items.push((root,"plugin".into()));
        }
        items.push((package,"package".into()));
    }
    let mut result=json!({"ok":true,"id":id,"purgedOutputs":purge,"removedPackage":false,
        "removedPlugin":null,"archivedPackage":installed,"archivedPlugin":archived,
        "restartRequired":archived.is_some(),"uninstallRun":null});
    if installed{
        result["warning"]=json!("앱 등록을 해제하고 설치 원본을 data/.removed- 보관 폴더로 옮겼습니다.");
    }
    Ok(Plan{items,result})
}
