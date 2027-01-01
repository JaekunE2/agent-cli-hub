use super::*;
use plan::Change;
fn ensure(path:&Path)->R<()>{
    let parent=path.parent().ok_or(IO)?;
    // The deepest supported profile location is .gemini/config/rules.
    for dir in parent.ancestors().take(3).collect::<Vec<_>>().into_iter().rev(){
        files::ensure(dir).map_err(|_|IO)?;
    }
    Ok(())
}
fn backup(change:&Change)->R<()>{
    ensure(&change.path)?;
    if text(&change.path)?!=change.before{return Err(STALE)}
    if let Some(old)=&change.before{
        let suffix=crate::schedule_write::new_uuid().map_err(|_|IO)?;
        let file=change.path.file_name().ok_or(IO)?.to_str().ok_or(IO)?;
        let backup=change.path.with_file_name(format!("{file}.hub-vault-{suffix}.bak"));
        put(&backup,old,None)?
    }
    Ok(())
}
fn restore(changes:&[&Change])->R<()>{
    for c in changes.iter().rev(){
        if let Some(old)=&c.before{
            put(&c.path,old,Some(&c.after))?
        }else{
            let file=File::open(&c.path)?;
            if text(&c.path)?.as_deref()!=Some(&c.after){return Err(STALE)}
            file.remove()?;
        }
    }
    Ok(())
}
pub(super) fn apply(changes:&[Change],file:&File,grants:&V)->R<()>{
    let pending=changes.iter().filter(|c|c.changed()).collect::<Vec<_>>();
    for c in &pending{backup(c)?}
    for (i,c) in pending.iter().enumerate(){
        if let Err(err)=put(&c.path,&c.after,c.before.as_deref()){
            restore(&pending[..i])?;
            return Err(err)
        }
    }
    if let Err(err)=file.save(grants){
        restore(&pending)?;
        return Err(err)
    }
    Ok(())
}

#[cfg(test)]
#[test]
fn concurrent_approval_change_restores_existing_and_new_profiles(){
    let dir=tempfile::tempdir().unwrap();
    let old=dir.path().join("profile.json");
    let new=dir.path().join("mcp.json");
    let state=dir.path().join("approvals.json");
    let guard=File::open(&state).unwrap();
    fs::write(&old,"previous settings").unwrap();
    fs::write(&state,"{}").unwrap();
    let edits=[
        Change{path:old.clone(),before:Some("previous settings".into()),after:"proposed".into()},
        Change{path:new.clone(),before:None,after:"fixture-private-value".into()}
    ];
    let error=apply(&edits,&guard,&json!({"mcp":{"next":true}})).unwrap_err();
    assert!(error.1.find("fixture-private-value").is_none());
    assert_eq!(fs::read_to_string(&old).unwrap(),"previous settings");
    assert!(!new.exists());
    assert_eq!(fs::read_to_string(&state).unwrap(),"{}");
}
