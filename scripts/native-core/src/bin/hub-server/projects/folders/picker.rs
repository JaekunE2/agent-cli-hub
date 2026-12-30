use super::*;

const DEFAULT_TITLE:&str="작업할 프로젝트 폴더를 선택하세요";

fn resolve_title(raw:Option<&str>)->Result<String>{
    let Some(s)=raw else{return Ok(DEFAULT_TITLE.to_owned())};
    let trimmed=s.trim();
    if trimmed.is_empty(){return Ok(DEFAULT_TITLE.to_owned())}
    if trimmed.chars().any(char::is_control)||trimmed.chars().count()>160{return Err(INVALID)}
    Ok(trimmed.to_owned())
}

pub(super) fn resolve_initial_dir(raw:&str,fallback:Option<&str>,workspace:Option<&Path>)->Option<PathBuf>{
    let mut candidates=Vec::new();
    if !raw.trim().is_empty(){
        if let Ok(start)=path(raw){
            candidates.extend(start.ancestors().take(8).map(Path::to_path_buf));
        }
    }
    if let Some(fb)=fallback.filter(|s|!s.trim().is_empty()){
        if let Ok(fb_path)=path(fb){candidates.push(fb_path)}
    }
    if let Some(ws)=workspace{candidates.push(ws.to_path_buf())}
    for key in ["USERPROFILE","HOME"]{
        if let Some(val)=std::env::var_os(key).filter(|v|!v.is_empty()){
            candidates.push(PathBuf::from(val));
        }
    }
    candidates.into_iter().find(|d|files::directory(d)==Ok(true))
}

#[cfg(windows)]
pub(super) fn select(raw:&str,fallback:Option<&str>,title:Option<&str>)->Result<V>{
    static ACTIVE:std::sync::Mutex<()>=std::sync::Mutex::new(());
    let _guard=ACTIVE.try_lock().map_err(|_|"이미 폴더 선택 창이 열려 있습니다.")?;
    if !raw.trim().is_empty(){path(raw)?;}
    if let Some(fb)=fallback.filter(|s|!s.trim().is_empty()){path(fb)?;}
    let dialog_title=resolve_title(title)?;
    let root=workspace().ok();
    let initial=resolve_initial_dir(raw,fallback,root.as_deref()).ok_or(INVALID)?;
    let picked=rfd::FileDialog::new().set_directory(&initial)
        .set_title(&dialog_title).pick_folder();
    if let Some(dir)=picked{
        let chosen=path(dir.to_str().ok_or(INVALID)?)?;
        if files::directory(&chosen)!=Ok(true){return Err(INVALID)}
        Ok(json!({"ok":true,"path":chosen,"cancelled":false}))
    }else{
        Ok(json!({"ok":false,"path":null,"cancelled":true}))
    }
}
#[cfg(not(windows))]
pub(super) fn select(_raw:&str,_fallback:Option<&str>,_title:Option<&str>)->Result<V>{
    Err("Windows에서만 탐색기를 사용할 수 있습니다.")
}

#[cfg(test)]
mod tests{
    use super::*;

    #[test]
    fn resolve_initial_dir_cases(){
        let tmp=tempfile::tempdir().unwrap();
        let base=tmp.path();
        let sub=base.join("existing");
        let fb=base.join("fallback");
        let ws=base.join("workspace");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::create_dir_all(&fb).unwrap();
        std::fs::create_dir_all(&ws).unwrap();

        assert_eq!(resolve_initial_dir(sub.to_str().unwrap(),Some(fb.to_str().unwrap()),Some(&ws)),Some(sub.clone()));
        let missing=sub.join("a").join("b");
        assert_eq!(resolve_initial_dir(missing.to_str().unwrap(),Some(fb.to_str().unwrap()),Some(&ws)),Some(sub.clone()));
        let mut deep=sub.clone();
        for i in 0..9{deep.push(format!("d{i}"));}
        assert_eq!(resolve_initial_dir(deep.to_str().unwrap(),Some(fb.to_str().unwrap()),Some(&ws)),Some(fb.clone()));
        assert_eq!(resolve_initial_dir("../bad",Some(fb.to_str().unwrap()),Some(&ws)),Some(fb.clone()));
        assert_eq!(resolve_initial_dir("",None,Some(&ws)),Some(ws.clone()));
        let expected_home=["USERPROFILE","HOME"].into_iter()
            .filter_map(std::env::var_os)
            .filter(|v|!v.is_empty())
            .map(PathBuf::from)
            .find(|p|files::directory(p)==Ok(true));
        assert_eq!(resolve_initial_dir("",None,None),expected_home);
    }

    #[test]
    fn resolve_title_validation(){
        assert_eq!(resolve_title(None).unwrap(),DEFAULT_TITLE);
        assert_eq!(resolve_title(Some("   ")).unwrap(),DEFAULT_TITLE);
        assert_eq!(resolve_title(Some("  폴더 선택  ")).unwrap(),"폴더 선택");
        assert!(resolve_title(Some("bad\ntitle")).is_err());
        assert!(resolve_title(Some(&"a".repeat(161))).is_err());
        assert_eq!(resolve_title(Some(&"a".repeat(160))).unwrap().len(),160);
    }
}
