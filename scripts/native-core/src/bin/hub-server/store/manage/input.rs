use super::*;
use crate::library::files;
use std::path::PathBuf;

pub(super) fn folder(name:&str)->Result<PathBuf,Fail>{
    let src=registry::source(name).ok_or_else(invalid)?;
    let path=PathBuf::from(text(&src["path"]));
    if !path.is_absolute()||!files::directory(&path).unwrap_or(false){
        return Err(bad("유효한 로컬 작업 폴더를 선택하세요."))
    }
    Ok(path)
}

pub(super) fn read(b:V,mode:&Change)->Result<(String,V),Fail>{
    if !b.is_object(){return Err(invalid())}
    let raw=if matches!(mode,Change::Import){
        let dir=folder(text(&b["dir"]))?;
        let bytes=files::read(&dir.join("app.json"),128*1024)
            .map_err(|_|bad("app.json의 크기와 경로를 확인하세요."))?
            .ok_or_else(||fail(Code::NOT_FOUND,"해당 폴더에 app.json 파일이 없습니다."))?;
        let mut v=disk::parse(&bytes).filter(V::is_object).ok_or_else(||bad("app.json 형식을 확인하세요."))?;
        v["cwd"]=json!(dir);
        v
    }else{b};
    let mut id=text(&raw["id"]).trim().to_ascii_lowercase();
    if let Change::Edit(fixed)=mode{
        if !id.is_empty() && &id!=fixed{return Err(bad("기존 앱의 ID는 변경할 수 없습니다."))}
        id=fixed.clone();
    }
    if !manifest::valid_id(&id)||matches!(id.as_str(),"constructor"|"prototype"){
        return Err(bad("앱 ID는 영문 소문자, 숫자, -, _로 구성된 2~48자여야 합니다."))
    }
    for name in ["settings","actions","secretRefs"]{
        if raw.get(name).is_some_and(|v|!v.is_array()){return Err(bad("목록 형식을 확인하세요."))}
    }
    for name in ["outputs","session","schedule","settingValues","env"]{
        if raw.get(name).is_some_and(|v|!v.is_object()){return Err(bad("설정 형식을 확인하세요."))}
    }
    Ok((id,raw))
}
