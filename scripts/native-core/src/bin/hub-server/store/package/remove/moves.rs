use super::*;
mod verify;

pub(super) struct Moves{
    base:PathBuf,
    backup:Option<PathBuf>,
    done:Vec<(PathBuf,PathBuf)>,
}
impl Moves{
    pub fn new(base:PathBuf)->Self{Self{base,backup:None,done:vec![]}}
    pub fn stage(&mut self,from:&Path,name:&str)->Result<(),Fail>{
        if name.starts_with("output-"){verify::file(from)?}else{verify::tree(from)?}
        if self.backup.is_none(){
            let tmp=tempfile::Builder::new().prefix(".removed-").tempdir_in(&self.base).map_err(|_|unavailable())?;
            self.backup=Some(tmp.keep());
        }
        let to=self.backup.as_ref().ok_or_else(unavailable)?.join(name);
        move_to(from,&to)?;
        self.done.push((from.into(),to));
        Ok(())
    }
    pub fn restore(self)->bool{
        let mut ok=true;
        for (from,to) in self.done.into_iter().rev(){
            ok&=move_to(&to,&from).is_ok();
        }
        if let Some(root)=self.backup{let _=fs::remove_dir(root);}
        ok
    }
    pub fn finish(self)->(Vec<String>,bool,bool){
        let mut removed=Vec::new();
        let (mut data,mut ok)=(false,true);
        for (from,to) in self.done{
            match to.file_name().and_then(|s|s.to_str()){
                Some("data")=>{
                    data=verify::tree(&to).is_ok()&&fs::remove_dir_all(&to).is_ok();
                    ok&=data;
                }
                Some(s) if s.starts_with("output-")=>{
                    if verify::file(&to).is_ok()&&fs::remove_file(&to).is_ok(){
                        removed.push(from.file_name().unwrap_or_default().to_string_lossy().into_owned());
                    }else{ok=false}
                }
                _=>{}
            }
        }
        if let Some(root)=self.backup{let _=fs::remove_dir(root);}
        (removed,data,ok)
    }
}
fn move_to(from:&Path,to:&Path)->Result<(),Fail>{
    for p in [from,to]{
        if !files::directory(p.parent().ok_or_else(conflict)?).map_err(|_|conflict())?{return Err(conflict())}
    }
    if !matches!(to.symlink_metadata(),Err(e) if e.kind()==std::io::ErrorKind::NotFound){return Err(conflict())}
    fs::rename(from,to).map_err(|_|conflict())
}
