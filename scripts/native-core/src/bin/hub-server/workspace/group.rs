use super::*;
mod members;
mod batch;

pub(super) fn run(id:&str,terms:&[V],default_only:bool,input:Option<V>)->Result<V>{
    let mut apply=false;
    let mut primary=V::Null;
    if let Some(b)=&input{
        store::fields(b,&["revision","primaryCwd","applyToSessions"],&[])?;
        apply=b["applyToSessions"].as_bool().ok_or(INVALID)?;
        if apply||!b["primaryCwd"].is_null(){primary=inspect(&b["primaryCwd"])?}
    }
    // Group membership stays fixed until the single workspace file has been replaced.
    let _groups=crate::sessions::WRITE.read().map_err(|_|IO)?;
    let index=crate::sessions::folder_index().map_err(|_|IO)?;
    let group=list(&index["groups"]).iter().find(|g|g["id"]==id).ok_or("GROUP_NOT_FOUND")?;
    let mut claims=Vec::new();
    store::with(input.is_some(),|s|{
        if s.get("groupFolders").is_some_and(|v|!v.is_object()){return Err(IO)}
        let row=&s["groupFolders"][id];
        let saved=if row["createdAt"]==group["createdAt"]{&row["primary"]}else{&V::Null};
        if default_only{
            if !saved.is_null(){folder::current(saved).ok_or("FOLDER_CHANGED")?;}
            return Ok(json!({"primaryCwd":saved["path"]}))
        }
        let batch=batch::Batch::collect(s,id,group,&index["assignments"],terms)?;
        let editable=batch.eligible.len();
        let skipped=batch.total-editable;
        let Some(b)=input else{
            return Ok(json!({"revision":batch.revision,"primaryCwd":saved["path"],"total":batch.total,
                "editable":editable,"running":batch.running,"skipped":skipped}))
        };
        if b["revision"]!=batch.revision{return Err(STALE)}
        let (changed,pending)=if apply{batch.apply(s,&primary,&mut claims)?}else{(0,0)};
        if primary.is_null(){
            if let Some(map)=s["groupFolders"].as_object_mut(){map.remove(id);}
        }else{
            folder::current(&primary).ok_or("FOLDER_CHANGED")?;
            s["groupFolders"][id]=json!({"createdAt":group["createdAt"],"primary":primary});
        }
        Ok(json!({"ok":true,"primaryCwd":primary["path"],"changed":changed,"pending":pending,"skipped":skipped}))
    })
}
