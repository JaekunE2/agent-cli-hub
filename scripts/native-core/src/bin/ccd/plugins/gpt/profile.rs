use super::*;
use std::path::{Path,Component};

pub(super) fn settings(root:&Path)->Result<V>{
    let Some(data)=store::read(&root.join("config.json"),2*1024*1024)?else{return Ok(V::Null)};
    decode(&data)
}
fn decode(data:&[u8])->Result<V>{
    serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(data))
        .map_err(|_|"계정 목록과 설정 형식을 확인하세요.".into())
}
pub(super) fn home(root:&Path,c:&V,key:&str)->Result<Option<PathBuf>>{
    if matches!(key,""|"default"){return Ok(None)}
    let usage=env::var_os("CCD_USAGE_DIR").map(PathBuf::from)
        .or_else(||c["usageDir"].as_str().map(PathBuf::from)).unwrap_or_else(||{
            let dir=root.with_file_name("ai-usage");
            if !dir.exists(){
                if let Some(home)=env::var_os("USERPROFILE").or_else(||env::var_os("HOME")){
                    return PathBuf::from(home).join("ai-usage-dashboard")
                }
            }
            dir
        });
    let mut dir=PathBuf::new();
    for part in root.join(usage).components(){
        if part==Component::ParentDir{if !dir.pop(){return Err(ACCOUNT.into())}}
        else{dir.push(part)}
    }
    let bytes=store::read(&dir.join("accounts.json"),2*1024*1024)?.ok_or(ACCOUNT)?;
    let data=decode(&bytes)?;
    let mut selected=list(&data["accounts"]).iter().filter(|a|a["type"]=="codex"&&
        ["id","label","email"].iter().any(|k|text(&a[*k]).eq_ignore_ascii_case(key)));
    let auth=PathBuf::from(text(&selected.next().ok_or(ACCOUNT)?["authPath"]));
    if selected.next().is_some()||auth.file_name().is_none_or(|n|!n.eq_ignore_ascii_case("auth.json")){
        return Err(ACCOUNT.into())
    }
    let dir=auth.parent().ok_or(ACCOUNT)?;
    store::directory(dir)?;
    let m=auth.symlink_metadata().map_err(|_|ACCOUNT)?;
    if !m.is_file()||m.len()==0||m.is_symlink(){return Err(ACCOUNT.into())}
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return Err(ACCOUNT.into())}
    }
    Ok(Some(dir.to_owned()))
}
