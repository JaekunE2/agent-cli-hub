use super::*;

impl Book{
    pub fn install(&mut self,i:usize,s:&Store,token:&str,vault_binding:&str)->Result<(),String>{
        let row=&mut self.items[i];
        let body=row.content(&self.project).ok_or(BAD)?;
        let dir=row.profile(s).ok_or(MISSING)?;
        if !auto::enabled(s,"")||!auto::enabled(s,&row.sid){return Err(INVALID.into())}
        let profile=(row.agent!="agy").then_some(dir.as_path());
        let result=snippets::install_learned(&row.agent,profile,&row.id,&body,&self.project,token,vault_binding);
        row.status=if result.is_ok(){"active"}else{"blocked"}.into();
        row.reason=result.err().map(str::to_owned);
        Ok(())
    }
}

pub(in crate::project_memory) fn settings(s:&Store,b:&V,token:&str)->Output{
    if !auto::available(s){return Err(INVALID.into())}
    let mut book=Book::load(s)?;
    let vault=snippets::learning_vault();
    let enabled=auto::enabled(s,"");
    if let Some(op)=b.get("op"){
        if b["revision"]!=book.revision(&vault){return Err(STALE.into())}
        if op!="preview"&&b["confirmed"]!=true{return Err(INVALID.into())}
        if op=="set"{
            let mode=text(&b["mode"]);
            if !matches!(mode,"off"|"draft"|"auto")||mode!="off"&&!enabled||mode=="auto"&&vault.is_none(){
                return Err(INVALID.into())
            }
            book.mode=mode.into();
            book.since=crate::usage::millis();
            book.binding=vault.clone().unwrap_or_default();
        }else{
            let i=book.items.iter().position(|r|b["id"]==r.id).ok_or(MISSING)?;
            let item=&book.items[i];
            if op=="preview"{
                return Ok(json!({"content":item.content(&book.project).ok_or(BAD)?}))
            }
            if !matches!(item.status.as_str(),"draft"|"blocked"){return Err(STALE.into())}
            if op=="dismiss"{
                book.dismissed.push(book.items.remove(i).id);
            }else if op=="install"{
                book.install(i,s,token,vault.as_deref().ok_or(BAD)?)?;
            }else{return Err(INVALID.into())}
        }
        book.save()?;
    }
    let mode=if book.mode=="auto"&&vault.as_deref()!=Some(book.binding.as_str()){"off"}else{&book.mode};
    let items:Vec<_>=book.items.iter().map(|r|r.view(s,&book.project)).collect();
    Ok(json!({"mode":mode,"revision":book.revision(&vault),"items":items,
        "vaultReady":vault.is_some(),"projectEnabled":enabled}))
}
