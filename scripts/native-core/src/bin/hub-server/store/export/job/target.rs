use super::*;

fn invalid_path()->Fail{bad("링크가 없는 로컬 절대 경로를 선택하세요.")}
fn local_dir(p:&Path)->Result<PathBuf,Fail>{
    let raw=p.to_str().filter(|s|p.is_absolute()&&*s==s.trim()).ok_or_else(invalid_path)?;
    let source=registry::source(raw).ok_or_else(invalid_path)?;
    source["path"].as_str().map(PathBuf::from).ok_or_else(invalid_path)
}

pub(super) fn default_dir()->Result<PathBuf,Fail>{
    if let Some(home)=std::env::home_dir(){
        for folder in ["Downloads","Desktop"]{
            if let Ok(p)=local_dir(&home.join(folder)){
                if files::directory(&p)==Ok(true){return Ok(p)}
            }
        }
    }
    local_dir(&std::env::current_dir().map_err(|_|unavailable())?.join("data/exports"))
}

pub(super) fn name(app:&V)->String{
    let id:String=text(&app["id"]).chars().take(120).map(|c|{
        if c.is_ascii_alphanumeric()||"._-".contains(c){c}else{'_'}
    }).collect();
    let stem=if id.is_empty(){"app"}else{&id};
    format!("{stem}-share-{}.zip",chrono::Utc::now().format("%Y%m%d-%H%M"))
}

fn ensure(dir:&Path)->Result<(),Fail>{
    let mut parents=dir.ancestors().collect::<Vec<_>>();
    while let Some(p)=parents.pop(){
        if !crate::settings::check(p,true).map_err(|_|invalid_path())?{
            files::ensure(p).map_err(|_|invalid_path())?;
        }
    }
    Ok(())
}

pub(super) fn prepare(app:&V,b:&V)->Result<(PathBuf,Option<TempDir>,PathBuf),Fail>{
    let (dir,temp)=if b["browserOnly"]==true{
        let parent=local_dir(&std::env::temp_dir())?;
        let t=tempfile::Builder::new().prefix("ach-app-dl-").tempdir_in(parent).map_err(|_|unavailable())?;
        (t.path().to_owned(),Some(t))
    }else{
        let s=text(&b["destDir"]).trim();
        if !b["destDir"].is_null()&&!b["destDir"].is_string(){return Err(invalid_path())}
        let dir=if s.is_empty(){default_dir()?}else{local_dir(Path::new(s))?};
        ensure(&dir)?;
        (dir,None)
    };
    let name=name(app);
    let base=name.trim_end_matches(".zip");
    for i in 1..=99{
        let path=if i==1{dir.join(&name)}else{dir.join(format!("{base}-{i}.zip"))};
        match path.symlink_metadata(){
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return Ok((dir,temp,path)),
            Err(_)=>return Err(invalid_path()),
            Ok(_)=>{}
        }
    }
    Err(fail(Code::CONFLICT,"저장 폴더에 동일한 이름의 파일이 너무 많습니다."))
}
