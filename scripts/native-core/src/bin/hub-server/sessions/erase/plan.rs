use super::*;
pub(super) struct Plan{src:Source,files:stage::Set,backup:backup::Proof}
pub(super) fn prepare(id:&str)->Result<Option<Plan>>{
    let src=if crate::structured::valid_id(id){
        let _chat=crate::local_llm::settings::WRITE.try_lock().map_err(|_|BUSY)?;
        crate::structured::local_record(id)?
    }else{
        if policy::read().ok_or(IO)?.hidden.contains(id){return Ok(None)}
        let src=catalog::current(id).ok_or((Code::NOT_FOUND,"대화를 찾을 수 없습니다."))?;
        if !matches!(src.agent,"codex"|"claude"|"agy")||src.file().is_none(){return Err(BUSY)}
        src
    };
    let files=stage::Set::new(&src)?;
    let backup=backup::Proof::prepare(&src)?;
    Ok(Some(Plan{src,files,backup}))
}
impl Plan{
    pub(super) fn finish(self)->Result<V>{
        let _backup=backup::ACCESS.try_write().map_err(|_|BUSY)?;
        let _guard=WRITE.write().map_err(|_|IO)?;
        let local=self.src.agent=="local";
        let _chat=if local{
            let lock=crate::local_llm::settings::WRITE.try_lock().map_err(|_|BUSY)?;
            if crate::structured::local_record(&self.src.id)?.mtime!=self.src.mtime{return Err(BUSY)}
            Some(lock)
        }else{None};
        let f=disk::File::open(PROJECTS)?;
        let mut data=f.read()?.unwrap_or_else(||json!({"projects":[],"links":{},"hidden":[]}));
        if data.is_array(){data=json!({"projects":data,"links":{},"hidden":[]})}
        if data.is_object()&&data.get("projects").is_none(){data["projects"]=json!([]);}
        if !data["projects"].is_array(){return Err(IO)}
        if data.get("hidden").is_none(){data["hidden"]=json!([])}
        let hidden=data["hidden"].as_array_mut().ok_or(IO)?;
        if hidden.iter().any(|v|*v==self.src.id){return Err(CONFLICT)}
        hidden.push(json!(self.src.id));
        self.backup.confirm()?;
        let staged=self.files.stage()?;
        self.backup.confirm()?;
        f.save(&data)?;
        policy::invalidate(PROJECTS);
        let clean=staged.commit();
        drop(_chat);
        drop(_guard);
        drop(_backup);
        let indexes=indexes::clean(&self.src).is_ok();
        let smart=crate::history::smart::forget(&self.src.id);
        let mut result=json!({"ok":true,"cleanupPending":!clean||!indexes||!smart});
        if local{crate::structured::removed(&self.src.id)}
        result[if local{"deletedLocal"}else{"deletedCli"}]=json!(clean);
        Ok(result)
    }
}
