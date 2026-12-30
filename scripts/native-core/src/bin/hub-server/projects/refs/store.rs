use super::*;
mod pins;
mod list;
pub(super) use list::files as entries;
use std::sync::Mutex;
pub(super) fn handle(h:&Hub,op:&str,method:&str,b:&V,remote:bool)->Result<Response>{
    static LOCKS:[Mutex<()>;32]=[const{Mutex::new(())};32];
    let id=s(&b["projectId"]);
    if id.is_empty()||id.len()>120{return Err(bad())}
    let k=id.bytes().fold(0usize,|x,y|(x*31+y as usize)%LOCKS.len());
    let _guard=LOCKS[k].lock().map_err(|_|failure())?;
    let p=existing(id).ok_or_else(bad)?;
    let token=&h.auth.token;
    let read=matches!(method,"GET"|"HEAD");
    if !read&&p["archivedAt"].as_u64().unwrap_or(0)>0{return Err(stale())}
    let received=if op=="/api/projects/contract"{
        let preview=contract::receive(&p,b,token)?;
        if b.get("accept").is_none(){return Ok(Json(preview).into_response())}
        Some(preview)
    }else{None};
    let dir=scope::dir(&p,b,op=="/api/projects/refs"&&method!="DELETE")?;
    let mut data=json!({"ok":true,"maxFileMb":if remote{4}else{25}});
    if !remote{data["dir"]=json!(dir)}
    if let Some(preview)=received{
        data["commit"]=preview["commit"].clone();
    }else if !read||op.ends_with("/file"){
        let name=scope::name(&b["name"])?;
        if remote&&!scope::public(name,token){return Err(denied())}
        let file=dir.join(name);
        if op.ends_with("/file"){return download::get(&file,remote,token)}
        if method=="DELETE"{
            let old=files::read(&file,MAX).map_err(|_|bad())?;
            if old.is_some(){
                if remote{download::private(&file,old.as_ref().unwrap(),token)?}
                fs::remove_file(&file).map_err(|_|failure())?;
            }
            pins::set(&dir,name,false)?;
        }else if let Some(pin)=b.get("pin"){
            pins::set(&dir,name,pin.as_bool().ok_or_else(bad)?)?;
        }else{
            upload::save(&file,b,remote,token)?;
            data["file"]=list::entry(&file,false,remote).ok_or_else(failure)?;
        }
    }
    data["files"]=V::Array(entries(&dir,remote,token)?);
    if !read{crate::events::publish(&h.bus,"projects",&json!({"projectId":id}));}
    Ok(Json(data).into_response())
}
