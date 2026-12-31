use super::*;
pub(super) fn parents(root:&Path,rel:&Path,create:bool)->Result<(),Error>{
    let mut dir=root.to_owned();
    for c in rel.parent().ok_or(Error::Invalid)?.components(){
        let std::path::Component::Normal(child)=c else{return Err(Error::Invalid)};
        dir.push(child);
        if create&&plain(&dir)?.is_none(){fs::create_dir(&dir)?}
        if plain(&dir)?.is_some_and(|m|!m.is_dir()){return Err(Error::Invalid)}
    }
    Ok(())
}
impl Plan<'_>{
    pub(super) fn add(&mut self,label:&str,path:&str,convert:impl FnOnce(V)->Result<(V,usize),Error>){
        let rel=Path::new(path);
        let result=(||{
            parents(self.source,rel,false)?;
            parents(self.target,rel,false)?;
            let src=self.source.join(rel);
            let Some(meta)=plain(&src)? else{return Ok("원본 없음".into())};
            if !meta.is_file(){return Err(Error::Invalid)}
            if let Some(old)=plain(&self.target.join(rel))?{
                if !old.is_file(){return Err(Error::Invalid)}
                return Ok("기존 파일 유지".into())
            }
            if self.files.iter().any(|(f,_)|f==rel){return Err(Error::Invalid)}
            if self.bytes as u64+meta.len()>64*1024*1024{return Err(Error::Invalid)}
            let (value,count)=convert(portable::read(&src)?.ok_or(Error::Invalid)?)?;
            if count==0{return Ok("빈 목록".into())}
            let bytes=serde_json::to_vec(&value)?;
            if self.bytes+bytes.len()>64*1024*1024{return Err(Error::Invalid)}
            self.bytes+=bytes.len();
            self.files.push((rel.to_owned(),bytes));
            Ok(format!("추가 예정 {count}건"))
        })();
        self.report.push(format!("{label} · {}",result.unwrap_or_else(|_|"제외 (형식·경로·크기 확인 필요)".into())));
    }
}
