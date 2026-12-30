use super::*;
pub(super) struct File{path:PathBuf,before:Option<Vec<u8>>}
pub(super) struct Change(File,Vec<u8>);
fn checked(path:&Path,limit:usize)->Result<Option<Vec<u8>>>{
    files::directory(path.parent().ok_or(IO)?).map_err(|_|IO)?;
    files::read(path,limit).map_err(|_|IO)
}
impl File{
    pub fn open(path:PathBuf)->Result<Self>{
        let before=checked(&path,MAX)?;
        Ok(Self{path,before})
    }
    pub fn json(&self)->Result<Option<V>>{
        self.before.as_deref().map(|raw|serde_json::from_slice(raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(raw))
            .map_err(|_|IO)).transpose()
    }
    pub fn stage(self,list:&mut Vec<Change>,body:Vec<u8>)->Result<()>{
        if body.len()>MAX{return Err(LARGE)}
        if self.before.as_deref()!=Some(&body){list.push(Change(self,body))}
        Ok(())
    }
}
impl Change{
    fn apply(&self)->Result<()>{
        let path=&self.0.path;
        let parent=path.parent().ok_or(IO)?;
        let dirs:Vec<_>=parent.ancestors().collect();
        for dir in dirs.into_iter().rev(){files::ensure(dir).map_err(|_|IO)?}
        let result=if let Some(prior)=&self.0.before{files::edit(path,&self.1,prior)}
            else{files::create(path,&self.1)};
        result.map_err(|_|IO)
    }
    fn undo(&self)->Result<()>{
        let path=&self.0.path;
        if checked(path,MAX)?.as_deref()!=Some(&self.1){return Err(IO)}
        if let Some(prior)=&self.0.before{files::edit(path,prior,&self.1).map_err(|_|IO)}
        else{std::fs::remove_file(path).map_err(|_|IO)}
    }
}
// Validate every file before committing, and roll back only content we still own.
pub(super) fn apply(pending:&[Change])->Result<()>{
    for (i,change) in pending.iter().enumerate(){
        if let Err(e)=change.apply(){
            let mut failed=false;
            for done in pending[..i].iter().rev(){failed|=done.undo().is_err()}
            if failed{return Err((Code::CONFLICT,"복원 중 외부 변경이 감지되었습니다. 일부 설정을 확인하세요."))}
            return Err(e)
        }
    }
    Ok(())
}
