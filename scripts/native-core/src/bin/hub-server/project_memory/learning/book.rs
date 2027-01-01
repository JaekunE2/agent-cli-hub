use super::*;

#[derive(Default,Serialize,Deserialize)]
pub(super) struct Book{
    pub mode:String,pub since:i64,pub binding:String,
    pub items:Vec<Entry>,pub dismissed:Vec<String>,
    #[serde(skip)]pub project:String,
    #[serde(skip)]file:PathBuf,
    #[serde(skip)]before:Option<Vec<u8>>,
}
fn path(s:&Store)->Result<PathBuf,String>{
    let data=std::env::current_dir().map_err(|_|BAD)?.join("data");
    Ok(data.join("skill-learning").join(format!("{}.json",digest(s.key.as_bytes()))))
}
impl Book{
    pub fn exists(s:&Store)->bool{path(s).is_ok_and(|p|p.is_file())}
    pub fn load(s:&Store)->Result<Self,String>{
        let file=path(s)?;
        let dir=file.parent().ok_or(BAD)?;
        let before=if files::directory(dir)?{files::read(&file,1<<20)?}else{None};
        let mut book:Self=match before.as_deref(){
            Some(data)=>serde_json::from_slice(data).map_err(|_|BAD)?,
            None=>Self{mode:"off".into(),..Default::default()}
        };
        if !matches!(book.mode.as_str(),"auto"|"draft"|"off")||book.items.len()>128{return Err(BAD.into())}
        book.project=digest(s.key.as_bytes());
        book.before=before;
        book.file=file;
        Ok(book)
    }
    pub fn accepting(&self,at:i64)->bool{
        self.mode!="off"&&at>=self.since&&
            (self.mode!="auto"||snippets::learning_vault().as_deref()==Some(self.binding.as_str()))
    }
    pub fn add(&mut self,item:Entry)->Result<bool,String>{
        if self.dismissed.contains(&item.id)||self.items.iter().any(|r|r.id==item.id){return Ok(false)}
        if self.items.len()>=128{return Err(BAD.into())}
        self.items.insert(0,item);
        Ok(true)
    }
    pub fn revision(&self,vault:&Option<String>)->String{
        let original=self.before.as_deref().unwrap_or_default();
        digest(format!("{}:{}:{}",self.project,digest(original),vault.as_deref().unwrap_or("")).as_bytes())
    }
    pub fn save(&mut self)->Result<(),String>{
        let bytes=serde_json::to_vec(self).map_err(|_|BAD)?;
        if bytes.len()>1<<20{return Err(BAD.into())}
        let dir=self.file.parent().ok_or(BAD)?;
        files::ensure(dir.parent().ok_or(BAD)?)?;
        files::ensure(dir)?;
        if let Some(old)=&self.before{files::edit(&self.file,&bytes,old)?}
        else{files::create(&self.file,&bytes)?}
        self.before=Some(bytes);
        Ok(())
    }
}
