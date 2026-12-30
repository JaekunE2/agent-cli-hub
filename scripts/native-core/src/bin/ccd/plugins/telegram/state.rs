use super::*;
use std::fs::{OpenOptions,File};
const ACTIVE:&str="기존 Telegram 브리지 상태를 확인하세요.";
pub(super) struct Data{
    pub value:V,raw:Option<Vec<u8>>,path:PathBuf
}
impl Data{
    pub fn load(root:&Path)->Result<Self>{
        let path=root.join("telegram-bridge-state.json");
        let (raw,value)=read(&path)?;
        if !value["offset"].is_null()&&!value["offset"].is_u64(){return Err(BAD.into())}
        Ok(Self{raw,value,path})
    }
    pub fn save(&mut self)->Result<()>{
        let bytes=serde_json::to_vec(&self.value).map_err(|_|BAD)?;
        if bytes.len()>1024*1024{return Err(BAD.into())}
        store::save(&self.path,self.raw.as_deref(),&bytes)?;
        self.raw=Some(bytes);
        Ok(())
    }
    pub fn owner(&self,allowed:&HashSet<i64>)->Option<i64>{
        user(&self.value["owner"]).filter(|n|allowed.contains(n))
    }
}
pub(super) fn lease(root:&Path)->Result<File>{
    let path=root.join("telegram-bridge.pid");
    let lock=root.join("telegram-bridge.lock");
    store::directory(root)?;
    if lock.exists(){store::read(&lock,64)?;}
    let guard=OpenOptions::new().write(true).read(true).create(true).truncate(false).open(lock).map_err(|_|ACTIVE)?;
    guard.try_lock().map_err(|_|ACTIVE)?;
    let old=store::read(&path,32)?;
    if let Some(data)=&old{
        let n=std::str::from_utf8(data).ok().and_then(|s|s.trim().parse::<u32>().ok()).ok_or(ACTIVE)?;
        if n>0&&!gone(n){return Err(ACTIVE.into())}
    }
    store::save(&path,old.as_deref(),std::process::id().to_string().as_bytes())?;
    Ok(guard)
}
#[cfg(windows)]
fn gone(pid:u32)->bool{
    use windows_sys::Win32::{Foundation::{CloseHandle,GetLastError,ERROR_INVALID_PARAMETER},System::Threading::*};
    // Query only. Fail closed when an existing bridge's ownership is uncertain.
    unsafe{
        let h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if h.is_null(){return GetLastError()==ERROR_INVALID_PARAMETER}
        let mut code=0;
        let ok=GetExitCodeProcess(h,&mut code)!=0;
        CloseHandle(h);
        ok&&code!=259
    }
}
#[cfg(not(windows))]
fn gone(_pid:u32)->bool{false}
