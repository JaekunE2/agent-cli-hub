use super::*;
#[cfg(windows)] pub(super) mod companion;
const UNKNOWN:&str="터미널 프로세스의 소유자를 확인할 수 없습니다.";
#[cfg(windows)]
fn inspect(pid:u32,ignore_console:bool)->Option<(String,Vec<V>)>{
    use windows_sys::Win32::{Foundation::*,System::Diagnostics::ToolHelp::*};
    let mut root=None;
    let mut rows=vec![];
    let console:Vec<_>="conhost.exe".encode_utf16().chain([0]).collect();
    let mut parents=std::collections::HashSet::new();
    unsafe{
        let handle=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
        if handle==INVALID_HANDLE_VALUE{return None}
        let mut row=PROCESSENTRY32W::default();
        row.dwSize=std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut more=Process32FirstW(handle,&mut row);
        while more!=0{
            let parent=row.th32ParentProcessID;
            let name=&row.szExeFile;
            if !ignore_console||!name.starts_with(&console){parents.insert(parent);}
            let id=row.th32ProcessID;
            if id==pid||parent==pid{
                let bytes=&row.szExeFile;
                let name=String::from_utf16_lossy(&bytes[..bytes.iter().position(|x|*x==0).unwrap_or(bytes.len())]);
                if id==pid&&parent==std::process::id(){root=Some(name.to_ascii_lowercase())}
                else if parent==pid&&!name.eq_ignore_ascii_case("conhost.exe"){
                    rows.push(json!({"pid":id,"name":name}))
                }
            }
            more=Process32NextW(handle,&mut row);
        }
        let valid=GetLastError()==ERROR_NO_MORE_FILES;
        CloseHandle(handle);
        if !valid{return None}
    }
    for v in &mut rows{v["hasChildren"]=parents.contains(&(v["pid"].as_u64()? as u32)).into()}
    Some((root?,rows))
}
#[cfg(not(windows))]
fn inspect(_:u32)->Option<(String,Vec<V>)>{None}
pub(super) fn list(t:&V)->Result<Vec<V>,&'static str>{
    if !t["exited"].is_null(){return Ok(vec![])}
    let pid=t["pid"].as_u64().filter(|n|*n>0).ok_or(UNKNOWN)? as u32;
    let (exe,rows)=inspect(pid,fresh_codex(t)).ok_or(UNKNOWN)?;
    let cli=t["agent"].as_str().or(t["kind"].as_str()).unwrap_or_default();
    if !matches!(cli,"codex"|"claude"|"agy"|"cmd"|"pwsh"|"powershell")||
        exe!=format!("{cli}.exe")&&!(cli=="codex"&&exe=="codex-x86_64-pc-windows-msvc.exe"){
        return Err(UNKNOWN)
    }
    Ok(rows)
}
pub(super) fn fresh_codex(t:&V)->bool{
    t["agent"]=="codex"&&t["sessionId"].is_null()&&t["lastInputAt"]==0&&
    t["queuedChatCount"]==0&&t["turnEndedAt"].as_u64().unwrap_or(0)==0&&
    ["operator","needsInput","turnActive","hasInitialPrompt","startupHandling","startupBlock","remoteRun",
     "research","projectTask","appSession","restoring","dispatchPending"].iter().all(|k|t[*k].is_null()||t[*k]==false)&&
    t["exited"].is_null()&&matches!(t["status"].as_str(),Some("unknown"|"idle"))
}
pub(super) fn alone(t:&V,allow_companion:bool)->Result<(),&'static str>{
    let rows=list(t)?;
    if rows.is_empty(){return Ok(())}
    #[cfg(windows)]
    if allow_companion&&t["agent"]=="codex"&&t["status"]=="idle"&&companion::idle(t,&rows)==Some(true){return Ok(())}
    #[cfg(not(windows))] let _=allow_companion;
    Err("하위 프로세스가 실행 중입니다. 해당 작업을 먼저 확인하세요.")
}
