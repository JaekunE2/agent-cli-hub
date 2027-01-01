use super::*;
impl Vault{
    pub(super) fn active(&self,p:&inspect::Profile,n:&str,body:&str,row:&V)->R<bool>{
        for id in self.m["removedSkills"].as_array().into_iter().flatten(){
            if id.as_str().ok_or(IO)?.eq_ignore_ascii_case(n){return Err(STALE)}
        }
        let Some(map)=self.m["skills"].as_object() else{return Ok(false)};
        if !map.keys().any(|id|id.eq_ignore_ascii_case(n)){return Ok(false)}
        // A disabled, edited or unlinked skill belongs to the user. Never repair on retry.
        let dir=self.root.join("skills").join(n);
        let doc=dir.join("SKILL.md");
        if map.get(n)!=Some(row)||text(&doc)?.as_deref()!=Some(body)||
            p.dirs.iter().any(|d|inspect::slot(&d.join(n),&dir)!="linked"){return Err(STALE)}
        access::writable(&doc)?;
        Ok(true)
    }

    pub(super) fn install(mut self,p:&inspect::Profile,n:&str,body:&str,row:V,binding:&str)->R<bool>{
        if self.binding!=binding{return Err(STALE)}
        if self.active(p,n,body,&row)?{return Ok(false)}
        let base=self.root.join("skills");
        let dir=base.join(n);
        let list=names(&base)?;
        if list.len()>=4096||list.iter().any(|id|id.eq_ignore_ascii_case(n)){return Err(STALE)}
        for d in &p.dirs{
            if inspect::slot(&d.join(n),&dir)!="empty"{return Err(STALE)}
        }
        self.m["skills"][n]=row;
        files::ensure(&self.root).map_err(|_|IO)?;
        files::ensure(&base).map_err(|_|IO)?;
        commit(&self.root,p,n,body,self.file,&self.m)
    }
}

// Reserve a new directory before linking. A failed manifest compare-and-save
// removes only this document and the links created in this attempt.
pub(super) fn commit(root:&Path,p:&inspect::Profile,n:&str,body:&str,file:File,m:&V)->R<bool>{
    let dir=root.join("skills").join(n);
    fs::create_dir(&dir).map_err(|_|STALE)?;
    let mut undo=skills::Undo::default();
    let result=skills::reconcile(root,p,n,true,&mut undo).and_then(|changed|{
        if changed!=p.dirs.len()||p.dirs.iter().any(|d|inspect::slot(&d.join(n),&dir)!="linked"){
            return Err(STALE)
        }
        documents::restore(&dir.join("SKILL.md"),body,None,file,m)
    });
    if let Err(err)=result{
        undo.restore()?;
        if files::directory(&dir).map_err(|_|IO)?{let _=fs::remove_dir(dir);}
        return Err(err)
    }
    Ok(true)
}
