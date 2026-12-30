use super::*;
use std::path::Path;
use std::fs;
const LIMIT:u64=64<<20;
#[derive(Default)]
struct Scope{nodes:usize,bytes:u64,files:HashSet<String>}
impl Scope{
    fn add(&mut self,root:&Path,id:String)->Option<()>{
        self.nodes+=1;
        if self.nodes>1024||id.encode_utf16().count()>240||id.contains(['\\',':']){return None}
        if id.split('/').any(|v|v.is_empty()||v.ends_with(['.',' '])||
            matches!(v.to_ascii_lowercase().as_str(),".git"|".hub-worktrees"|".token"|".env"|".ssh")||
            v.to_ascii_lowercase().starts_with(".env.")){return None}
        let path=root.join(&id);
        files::directory(path.parent()?).ok()?;
        if path.try_exists().ok()?{
            let m=path.symlink_metadata().ok()?;
            if !crate::archive::file::plain(&m){return None}
            if m.is_dir(){
                for item in fs::read_dir(path).ok()?{
                    let child=item.ok()?.file_name().into_string().ok()?;
                    self.add(root,format!("{id}/{child}"))?;
                }
                return Some(())
            }
            if !m.is_file()||m.len()>LIMIT-self.bytes{return None}
            self.bytes+=m.len();
        }
        self.files.insert(id);
        Some(())
    }
}
pub(super) fn inspect(cwd:&str,paths:&[V])->Option<String>{
    let root=files::absolute(cwd).ok()?;
    if !files::directory(&root).ok()?{return None}
    let mut scope=Scope::default();
    for p in paths{scope.add(&root,p.as_str()?.replace('\\',"/"))?}
    let mut names:Vec<_>=scope.files.into_iter().collect();
    names.sort_by(|a,b|a.encode_utf16().cmp(b.encode_utf16()));
    let mut hash=Sha256::new();
    for id in names{
        let file=root.join(&id);
        hash.update(json!(id).to_string().as_bytes());
        files::directory(file.parent()?).ok()?;
        let Some(data)=files::read(&file,LIMIT as usize).ok()? else{hash.update(b"deleted");continue};
        let m=file.symlink_metadata().ok()?;
        #[cfg(unix)]
        let mode=std::os::unix::fs::MetadataExt::mode(&m);
        #[cfg(not(unix))]
        let mode=if m.permissions().readonly(){0o100444}else{0o100666};
        hash.update(mode.to_string().as_bytes());
        hash.update(Sha256::digest(data));
    }
    Some(crate::hex(&hash.finalize()))
}
