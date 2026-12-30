use super::*;
fn folder(r:&Root)->Result<PathBuf>{
    let data=history::data()?;
    let same=r.dir.components().next()==data.components().next();
    let dir=if same{data.join("code-trash")}else{
        let top=r.dir.ancestors().find(|p|plain(&p.join(".git")).is_some()).unwrap_or(&r.dir);
        top.parent().ok_or_else(bad)?.join(".hub-trash")
    };
    files::ensure(&dir).map_err(|_|io())?;
    Ok(dir)
}
pub(super) fn put(r:&Root,f:&File)->Result<V>{
    store(r,f,None,false)
}
pub(in crate::code) fn reviewed(r:&Root,f:&File,seal:&str,link:bool)->Result<V>{
    if r.remote||seal.is_empty()||!review::matches(&f.full,seal,link){return Err(denied())}
    store(r,f,Some(seal),link)
}
fn store(r:&Root,f:&File,seal:Option<&str>,link:bool)->Result<V>{
    if !link{plain(&f.full).ok_or_else(missing)?;}
    let id=uuid()?;
    let dir=folder(r)?.join(&id);
    fs::create_dir(&dir).map_err(|_|io())?;
    let mut original=json!({"root":r.dir,"path":f.rel});
    if let Some(stamp)=seal{original["stamp"]=json!(stamp);original["link"]=json!(link)}
    let meta=dir.join("original.json");
    files::create(&meta,original.to_string().as_bytes()).map_err(|_|io())?;
    let item=dir.join("item");
    let transfer=if link{move_link}else{move_item};
    if let Err(e)=transfer(&f.full,&item){
        let _=fs::remove_file(meta);
        let _=fs::remove_dir(dir);
        return Err(e)
    }
    if seal.is_some_and(|s|!review::matches(&item,s,link)){
        let _=transfer(&item,&f.full);
        return Err(denied())
    }
    let mut result=json!({"ok":true,"path":f.rel,"id":id});
    if !r.remote{result["backup"]=json!(dir)}
    Ok(result)
}
pub(super) fn take(r:&Root,f:&File,id:&str)->Result<()>{
    if !crate::history::files::valid(id){return Err(bad())}
    let dir=folder(r)?.join(id);
    if !files::directory(&dir).map_err(|_|denied())?{return Err(missing())}
    let meta=dir.join("original.json");
    let b=files::read(&meta,16384).map_err(|_|denied())?.ok_or_else(missing)?;
    let old:V=serde_json::from_slice(&b).map_err(|_|bad())?;
    let item=dir.join("item");
    let link=old["link"]==true;
    let mut expected=json!({"root":r.dir,"path":f.rel});
    if let Some(stamp)=old.get("stamp"){
        if r.remote||!review::matches(&item,text(stamp),link){return Err(denied())}
        expected["stamp"]=stamp.clone();
        expected["link"]=json!(link);
    }
    if old!=expected{return Err(denied())}
    if link{move_link(&item,&f.full)?}else{move_item(&item,&f.full)?}
    let _=fs::remove_file(meta);
    let _=fs::remove_dir(dir);
    Ok(())
}
