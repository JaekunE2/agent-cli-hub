use super::*;

impl Candidate{
    fn current(&self)->bool{
        open(&self.root.label,&self.file.rel).is_some_and(|other|
            self.file.full==other.file.full&&self.parent==other.parent&&self.version==other.version)
    }

    fn apply_one(&self,next:Option<&str>)->Option<V>{
        if !self.current(){return None}
        let (r,f)=(&self.root,&self.file);
        if let Some(updated)=next{
            let query=match self.kind(){
                Kind::Text=>json!({"expectedHash":digest(self.source().as_bytes())}),
                Kind::New=>json!({"expectedMissing":true}),
                _=>return None,
            };
            write::save(r,f,&query,updated.as_bytes()).ok()?;
            let hash=digest(updated.as_bytes());
            if self.kind()==Kind::New{
                let after=snapshot::get(&f.full)?;
                if after.kind!=Kind::Text||after.text!=updated{return None}
                return Some(json!({"path":f.rel,"action":"undo-create","id":after.seal,"hash":hash}))
            }
            let versions=history::list(r,f,"").ok();
            let id=versions.as_ref().and_then(|v|v["ids"][0].as_str())
                .filter(|id|history::version(r,f,id).is_ok_and(|data|data==self.source().as_bytes()));
            Some(json!({"path":f.rel,"action":"restore","id":id,"hash":hash}))
        }else if self.kind()==Kind::New{
            operation::run(r,f,&json!({"action":"folder"})).ok()?;
            let after=snapshot::get(&f.full)?;
            if after.kind!=Kind::Folder{return None}
            Some(json!({"path":f.rel,"action":"undo-create","id":after.seal,"hash":digest(b""),"folder":true}))
        }else{
            let saved=operation::reviewed_trash(r,f,&self.version.seal,self.kind()==Kind::Link).ok()?;
            Some(json!({"path":f.rel,"action":"untrash","id":saved["id"]}))
        }
    }
}

// Validate every target before the first write. If an external writer races
// a later operation, restore earlier ones only while their approved hashes match.
pub(crate) fn apply(changes:&[(Candidate,Option<String>)])->std::result::Result<Vec<V>,Vec<V>>{
    let _write=dispatch::WRITE.blocking_lock();
    let mut receipts=vec![];
    if !changes.iter().all(|(c,_)|c.current()){return Err(receipts)}
    for (file,next) in changes{
        let Some(receipt)=file.apply_one(next.as_deref())else{
            let mut pending=vec![];
            for ((c,_),row) in changes.iter().zip(receipts).rev(){
                let mut q:V=row;
                q["expectedHash"]=q["hash"].clone();
                if operation::run(&c.root,&c.file,&q).is_err(){pending.push(q)}
            }
            return Err(pending)
        };
        receipts.push(receipt);
    }
    Ok(receipts)
}
