use super::*;

// The save and sync paths share the catalog write lock. File::save and put
// still compare the expected disk version so unrelated edits are preserved.
pub(in super::super) struct Checkpoint{
    manifest:PathBuf,old:V,doc:Option<(PathBuf,String,String)>
}
impl Checkpoint{
    pub(in super::super) fn capture(root:&Path,key:&str,b:&V)->R<Option<Self>>{
        if b["sync"]!=true||b["createOnly"]==true||!matches!(s(b,"action"),"save"|"targets"){return Ok(None)}
        let n=name(b)?;
        let (manifest,doc)=if key=="skill"{
            let p=root.join("skills").join(n).join("SKILL.md");
            let doc=text(&p)?.map(|old|{
                let new=b["content"].as_str().unwrap_or(&old).to_owned();
                (p,old,new)
            });
            if doc.is_none()&&b.get("content").is_some(){return Ok(None)}
            (root.join("manifest.json"),doc)
        }else if key=="mcp"{(root.join("mcp/servers.json"),None)}else{return Ok(None)};
        let (_,old)=object(&manifest)?;
        Ok(Some(Self{manifest,old,doc}))
    }
    pub(in super::super) fn sync(self,op:impl FnOnce()->R<V>)->R<V>{
        let current=File::open(&self.manifest)?;
        match op(){
            Ok(v)=>Ok(v),
            Err(err)=>{
                if let Some((path,before,after))=self.doc{
                    documents::restore(&path,&before,Some(&after),current,&self.old)?;
                }else{
                    current.save(&self.old)?;
                }
                Err(err)
            }
        }
    }
}
