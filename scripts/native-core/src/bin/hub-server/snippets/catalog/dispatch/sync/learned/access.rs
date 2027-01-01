use super::*;

pub(super) struct Vault{
    pub root:PathBuf,pub binding:String,pub file:File,pub m:V,
}

pub(crate) fn learning_vault()->Option<String>{
    let _guard=WRITE.lock().ok()?;
    Some(Vault::current().ok()?.binding)
}

impl Vault{
    pub(super) fn current()->R<Self>{
        let (root,default)=vault_selection()?;
        Self::read(root,default)
    }
    pub(super) fn read(root:PathBuf,default:bool)->R<Self>{
        let parent=root.parent().ok_or(BAD)?;
        if files::directory(&root).map_err(|_|IO)?{
            writable(&root)?;
            let skills=root.join("skills");
            if files::directory(&skills).map_err(|_|IO)?{writable(&skills)?}
        }else if default&&files::directory(parent).map_err(|_|IO)?{
            writable(parent)?;
        }else{return Err(MISS)}
        let path=root.join("manifest.json");
        let (file,m)=object(&path)?;
        if m.get("autoLoad").is_some_and(|v|v!=true){
            return Err((Code::CONFLICT,"공통 스킬 자동 적용이 꺼져 있습니다."))
        }
        if (!m["skills"].is_null()&&!m["skills"].is_object())||
            (!m["removedSkills"].is_null()&&!m["removedSkills"].is_array()){return Err(IO)}
        if path.try_exists().map_err(|_|IO)?{writable(&path)?}
        let binding=crate::schedule::storage::digest(root.to_str().ok_or(IO)?.as_bytes());
        Ok(Self{root,binding,file,m})
    }
}

// Never create a probe file. Normal writes still enforce OS permissions and CAS.
pub(super) fn writable(path:&Path)->R<()>{
    let meta=path.symlink_metadata().map_err(|_|IO)?;
    if meta.permissions().readonly()||meta.is_symlink(){return Err(IO)}
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::*;
        let rights=if meta.is_dir(){FILE_ADD_FILE|FILE_ADD_SUBDIRECTORY}else{FILE_WRITE_DATA};
        fs::OpenOptions::new().access_mode(rights)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT)
            .open(path).map_err(|_|IO)?;
    }
    Ok(())
}
