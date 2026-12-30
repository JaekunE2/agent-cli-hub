use super::*;

fn inside(cwd:&Path,name:&str)->bool{
    let Some(rel)=registry::relative(name)else{return false};
    let mut p=cwd.to_path_buf();
    for part in rel.components(){
        p.push(part);
        match p.symlink_metadata(){
            Ok(m) if m.is_dir()&&crate::archive::file::plain(&m)=>{},
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return true,
            _=>return false
        }
    }
    true
}

pub(super) fn validate(raw:&V,cwd:&Path)->Result<V,Fail>{
    let web_only=cwd.as_os_str().is_empty()&&raw["type"]=="url"
        &&text(&raw["hubPlugin"]).is_empty()&&["viewDir","dataDir"].iter()
            .all(|k|text(&raw["outputs"][*k]).trim().is_empty());
    if !web_only&&(!cwd.is_absolute()||cwd.to_str().is_none()||!crate::library::files::directory(cwd).unwrap_or(false)){
        return Err(bad("작업 폴더를 확인하세요."))
    }
    let plugin=text(&raw["hubPlugin"]).trim();
    if !plugin.is_empty()&&!inside(cwd,plugin){return Err(bad("hubPlugin은 앱 폴더 안의 폴더여야 합니다"))}
    let health=text(&raw["healthPath"]).trim();
    if !health.is_empty()&&(!health.starts_with('/')||health.len()<2||health.starts_with("//")
        ||health.split('/').any(|s|s=="..")||!health.bytes().all(|c|c.is_ascii_alphanumeric()||b"_./-".contains(&c))){
        return Err(bad("Invalid app healthPath"))
    }
    let data=&raw["outputs"];
    let view=text(&data["viewDir"]).trim();
    let dir=text(&data["dataDir"]).trim();
    if [view,dir].iter().any(|s|!s.is_empty()&&!inside(cwd,s)){
        return Err(bad("앱 산출물 경로는 앱 폴더 안에 있어야 합니다."))
    }
    Ok(json!({"viewDir":view,"viewGlob":val(&data["viewGlob"],"*.html"),
        "dataDir":dir,"dataGlob":val(&data["dataGlob"],"*.json")}))
}
