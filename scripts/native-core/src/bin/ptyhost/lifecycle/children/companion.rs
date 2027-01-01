use super::*;
use std::{path::PathBuf,os::windows::ffi::OsStringExt};
use windows_sys::Win32::{Foundation::*,System::Threading::*};

fn sample(pid:u32)->Option<(PathBuf,u64,u64)>{
    let mut buf=vec![0u16;32768];
    let mut n=buf.len() as u32;
    let mut start=FILETIME::default();
    let (mut end,mut kernel,mut user)=Default::default();
    unsafe{
        let h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if h.is_null(){return None}
        let ok=QueryFullProcessImageNameW(h,0,buf.as_mut_ptr(),&mut n)!=0&&
            GetProcessTimes(h,&mut start,&mut end,&mut kernel,&mut user)!=0;
        CloseHandle(h);
        if !ok{return None}
    }
    let ticks=|v:FILETIME|(v.dwHighDateTime as u64)<<32|v.dwLowDateTime as u64;
    if ticks(end)>0{return None}
    let path=PathBuf::from(std::ffi::OsString::from_wide(&buf[..n as usize]));
    Some((path,ticks(start),ticks(kernel)+ticks(user)))
}
// Only the explicit close of a never-used Codex may leave startup tools to /exit.
pub(in crate::lifecycle) fn startup(t:&V)->Option<bool>{
    let pid=u32::try_from(t["pid"].as_u64()?).ok()?;
    let (cli,start,_)=sample(pid)?;
    let tools=PathBuf::from(std::env::var_os("USERPROFILE")?).join(".agent-cli-hub/tools/codex").canonicalize().ok()?;
    if !cli.canonicalize().ok()?.starts_with(tools){return None}
    let node=PathBuf::from(std::env::var_os("ProgramFiles")?).join("nodejs/node.exe");
    let rows=list(t).ok()?;
    for child in &rows{
        if child["hasChildren"]!=false{return None}
        let (path,created,_)=sample(u32::try_from(child["pid"].as_u64()?).ok()?)?;
        // FILETIME uses 100 ns ticks. Only tools started in the first 15 seconds qualify.
        if created.checked_sub(start)? > 150_000_000{return None}
        if path!=node&&!path.ends_with("cua_node/bin/node_repl.exe")&&
            path!=cli.with_file_name("codex-code-mode-host.exe"){return None}
    }
    Some(list(t).ok()?==rows)
}
pub(super) fn idle(t:&V,rows:&[V])->Option<bool>{
    if rows.len()!=1||rows[0]["hasChildren"]!=false||rows[0]["name"]!="codex-code-mode-host.exe"{return None}
    let pid=u32::try_from(t["pid"].as_u64()?).ok()?;
    let cid=u32::try_from(rows[0]["pid"].as_u64()?).ok()?;
    let tools=PathBuf::from(std::env::var_os("USERPROFILE")?).join(".agent-cli-hub/tools/codex").canonicalize().ok()?;
    let (cli,started,_)=sample(pid)?;
    let before=sample(cid)?;
    if before.1<started||cli.file_name()? !="codex.exe"||!cli.canonicalize().ok()?.starts_with(&tools)||
       before.0!=cli.with_file_name("codex-code-mode-host.exe")||
       before.0.canonicalize().ok()?.parent()!=cli.canonicalize().ok()?.parent(){return None}
    std::thread::sleep(std::time::Duration::from_millis(150));
    Some(sample(cid)?==before&&sample(pid)?.1==started&&list(t).ok()?==rows)
}
