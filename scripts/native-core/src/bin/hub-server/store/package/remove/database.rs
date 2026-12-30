use super::*;

struct Change{path:PathBuf,before:Vec<u8>,after:Vec<u8>}

pub(super) fn commit(hub:&Path,store:&V,app:&V,stage:impl FnOnce()->Result<(),Fail>)->Result<(),Fail>{
    let id=text(&app["id"]);
    let mut changes=Vec::new();
    let mut written=0;
    let result=disk::write("apps.json",|v|{
        if *v!=*store{return Err(conflict())}
        for name in ["app-runs.json","app-updates.json"]{
            let (Some(before),mut db)=disk::snapshot(name)? else{continue};
            let table=if name=="app-runs.json"{
                if db.get(id).is_some_and(|r|!r.is_array()){return Err(conflict())}
                &mut db
            }else{&mut db["apps"]};
            if table.as_object_mut().ok_or_else(conflict)?.remove(id).is_some(){
                let after=serde_json::to_vec(&db).map_err(|_|unavailable())?;
                changes.push(Change{path:hub.join("data").join(name),before,after});
            }
        }
        idle(app)?;
        stage()?;
        for c in &changes{
            files::edit(&c.path,&c.after,&c.before).map_err(|_|conflict())?;
            written+=1;
        }
        v["apps"].as_array_mut().ok_or_else(conflict)?.retain(|a|a["id"]!=id);
        Ok(())
    });
    if let Err(err)=result{
        let mut restored=true;
        for c in changes[..written].iter().rev(){
            restored&=files::edit(&c.path,&c.before,&c.after).is_ok();
        }
        if !restored{return Err(fail(Code::CONFLICT,"앱 기록이 외부에서 변경되어 일부 기록을 복원하지 못했습니다."))}
        return Err(err)
    }
    Ok(())
}
