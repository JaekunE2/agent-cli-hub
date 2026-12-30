use super::*;
pub(super) fn resolve()->Result<(String,String,String)>{
    let var=|k:&str|env::var(k).unwrap_or_default();
    let hook=env::var("ACH_HOOK_PORT").unwrap_or_else(|_|"7777".into());
    let port=env::var("CCD_PORT").unwrap_or_else(|_|hook.clone());
    let custom=var("CCD_BASE");
    let local=custom.is_empty();
    let base=if local{
        let n=port.parse::<u16>().ok().filter(|n|*n>0).ok_or("Hub 포트를 확인하세요.")?;
        format!("http://127.0.0.1:{n}")
    }else{
        let u=reqwest::Url::parse(&custom).map_err(|_|"CCD_BASE 주소를 확인하세요.")?;
        if !matches!(u.scheme(),"https"|"http")||u.host_str().is_none()||u.query().is_some()||u.fragment().is_some()||
            !u.username().is_empty()||u.password().is_some(){return Err("CCD_BASE 주소를 확인하세요.".into())}
        custom.trim_end_matches('/').to_owned()
    };
    let mut token=var("CCD_TOKEN");
    if token.is_empty()&&local{
        let root=env::var_os("HUB_DIR").map(PathBuf::from).filter(|p|p.is_absolute())
            .or_else(||{
                let exe=env::current_exe().ok()?;
                let folder=exe.parent()?;
                if folder.file_name().is_some_and(|f|f.eq_ignore_ascii_case("runtime")){
                    return Some(folder.parent()?.join("hub"))
                }
                Some(folder.to_owned())
            }).ok_or("Hub 폴더를 확인하세요.")?;
        let file=root.join(".token");
        if file.symlink_metadata().is_ok_and(|m|m.is_file()&&m.len()<4096){
            token=std::fs::read_to_string(file).unwrap_or_default().trim().into();
        }
    }
    if token.trim().is_empty(){return Err("Hub의 인증 정보 또는 CCD_TOKEN을 확인하세요.".into())}
    let term=if local&&port==hook{var("ACH_TERM_ID")}else{String::new()};
    Ok((base,token,term))
}
