use super::*;
pub(super) struct Book{pub key:String,pub file:String,pub folder:PathBuf,pub remote:bool}
impl Book{
    pub fn new(key:String,file:String,remote:bool)->Result<Self,Fail>{
        if file.is_empty()||file.len()>4096{return Err(bad())}
        let root=std::env::current_dir().map_err(|_|error())?.join("data/artifact-reviews");
        let folder=root.join(crate::schedule::storage::digest(json!([key,file]).to_string().as_bytes()));
        files::directory(&folder).map_err(|_|denied())?;
        Ok(Self{key,file,folder,remote})
    }
    pub fn dir(&self,id:&str)->Result<PathBuf,Fail>{
        if !valid(id){return Err(bad())}
        let dir=self.folder.join(id);
        if !files::directory(&dir).map_err(|_|denied())?{return Err(missing())}
        Ok(dir)
    }
    pub fn create(&self,id:&str)->Result<(),Fail>{
        for p in self.folder.ancestors().take(3).collect::<Vec<_>>().into_iter().rev(){
            files::ensure(p).map_err(|_|error())?
        }
        fs::create_dir(self.folder.join(id)).map_err(|_|error())
    }
    pub fn row(&self,id:&str)->Result<V,Fail>{
        let b=files::read(&self.dir(id)?.join("review.json"),128*1024).map_err(|_|error())?.ok_or_else(missing)?;
        let row:V=serde_json::from_slice(&b).map_err(|_|error())?;
        if row["path"]!=self.file||row["scope"]!=self.key||row["id"]!=id{return Err(denied())}
        Ok(row)
    }
    pub fn save(&self,row:&V)->Result<(),Fail>{
        let file=self.dir(text(&row["id"]))?.join("review.json");
        files::atomic(&file,row.to_string().as_bytes()).map_err(|_|error())
    }
    pub fn file_for(&self,row:&V,version:&str)->Result<PathBuf,Fail>{
        let ext=Path::new(&self.file).extension().and_then(|e|e.to_str()).ok_or_else(bad)?;
        if !matches!(metadata::media::kind(&ext.to_ascii_lowercase()).0,"image"|"html")||!matches!(version,"before"|"after"){return Err(bad())}
        Ok(self.dir(text(&row["id"]))?.join(format!("{version}.{ext}")))
    }
    pub fn public(&self,mut row:V)->V{
        if self.remote{
            row["path"]=json!(super::super::remote::alias(&self.key,&self.file));
            row["message"]=V::Null;
            row["resume"]=V::Null;
        }
        row
    }
}
