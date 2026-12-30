use super::*;
#[cfg(windows)]
fn facts()->(Option<u32>,Option<u64>,bool){
    use std::ptr::null_mut;
    use windows_sys::Win32::{Storage::FileSystem::GetDiskFreeSpaceExW,System::Registry::*};
    let wide=|s:&str|s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let dir=wide(&std::env::var("SystemRoot").unwrap_or_default());
    let mut free=0;
    let disk=unsafe{GetDiskFreeSpaceExW(dir.as_ptr(),&mut free,null_mut(),null_mut())};
    let key=wide(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
    let value=wide("CurrentBuildNumber");
    let mut buf=[0u16;32];
    let mut bytes=std::mem::size_of_val(&buf) as u32;
    let read=unsafe{RegGetValueW(HKEY_LOCAL_MACHINE,key.as_ptr(),value.as_ptr(),RRF_RT_REG_SZ,
        null_mut(),buf.as_mut_ptr().cast(),&mut bytes)};
    let build=if read==0{String::from_utf16_lossy(&buf).trim_end_matches('\0').parse().ok()}else{None};
    let path=wide(r"SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending");
    let mut handle=null_mut();
    let pending=unsafe{RegOpenKeyExW(HKEY_LOCAL_MACHINE,path.as_ptr(),0,KEY_READ,&mut handle)}==0;
    if pending{unsafe{RegCloseKey(handle);}}
    (build,(disk!=0).then_some(free/1048576),pending)
}
#[cfg(not(windows))]
fn facts()->(Option<u32>,Option<u64>,bool){(None,None,false)}

pub fn describe(out:&mut V,chat:&V){
    let (build,free,pending)=facts();
    out["preflight"]=json!({"osVersion":if cfg!(windows){"Windows"}else{std::env::consts::OS},
        "memoryMb":out["maxMemoryMb"],"systemFreeMb":free});
    out["windows"]=json!(cfg!(windows));
    out["build"]=json!(build);
    out["rebootPending"]=json!(pending);
    out["clientDetected"]=json!(native::exe("WindowsSandbox.exe").is_some());
    out["cliDetected"]=out["available"].clone();
    if chat["cwd"].is_string(){out["workspace"]=chat["cwd"].clone()}
    if chat["agent"]=="local"{
        out["host"]=json!({"cwd":chat["cwd"],"workspaceDirs":rows(&chat["workspaceDirs"]),
            "fullFolderAccess":false,"autoApproveCommands":false,"autoApproveDeletes":false,
            "allowFileChanges":chat["editScope"].is_string(),"allowHostCommands":chat["commandScope"].is_string(),
            "readOnly":!chat["editScope"].is_string()&&!chat["commandScope"].is_string()});
    }
}
