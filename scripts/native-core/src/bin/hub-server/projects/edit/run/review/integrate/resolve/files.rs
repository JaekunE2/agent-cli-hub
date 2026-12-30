use super::*;
use stage::Stage;
struct File{name:String,mode:String,body:String,parts:Vec<sections::Section>}
pub(super) struct Merge{tree:String,files:Vec<File>,pub input:Vec<V>}
impl Merge{
    pub(super) fn read(stage:&Stage,v:&V,t:&V,token:&str)->Option<Self>{
        let (tree,names)=stage.merge(text(&v["head"]),text(&v["commit"]))?;
        if names.is_empty()||names.len()>64||v["conflicts"]!=names.len(){return None}
        let mut files=Vec::new();
        let mut input=Vec::new();
        let mut left=2*1024*1024;
        for name in names{
            if !privacy::allowed(&name,token)||!paths::allowed(t,&name){return None}
            let row=stage.call(&["ls-tree","-z",&tree,"--",&name])?;
            let (fields,actual)=row.strip_suffix('\0')?.split_once('\t')?;
            let (mode,blob)=fields.split_once(" blob ")?;
            if actual!=name||!matches!(mode,"100644"|"100755")||!repository::commit(blob){return None}
            let body=stage.call(&["cat-file","blob",blob])?;
            if body.len()>left||!privacy::safe(&body,token){return None}
            left-=body.len();
            let parts=sections::split(&name,&body,&mut input)?;
            files.push(File{name,mode:mode.into(),body,parts});
        }
        Some(Self{tree,files,input})
    }
    pub(super) fn resolved(&self,stage:&Stage,v:&V,t:&V,answer:&V,token:&str)->Option<V>{
        let rows=answer::checked(answer,self.input.len(),token)?;
        stage.call(&["read-tree",&self.tree])?;
        for file in &self.files{
            let new=sections::apply(&file.body,&file.parts,rows)?;
            if new.len()>1048576||!privacy::safe(&new,token){return None}
            let blob=stage.blob(&new)?;
            if !repository::commit(&blob){return None}
            stage.call(&["update-index","--cacheinfo",&file.mode,&blob,&file.name])?;
        }
        let tree=stage.call(&["write-tree"])?;
        clean::summary(stage,text(&v["head"]),tree.trim(),t)
    }
}
