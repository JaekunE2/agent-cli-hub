use super::*;
// A lease may be released only once its owner and every tracked child have exited.
// An inaccessible PID, a disconnected remote or a missing heartbeat alone is inconclusive.
#[cfg(windows)]
fn gone(n:u64)->bool{
    use windows_sys::Win32::{Foundation::{CloseHandle,GetLastError,ERROR_INVALID_PARAMETER},System::Threading::*};
    let Ok(pid)=u32::try_from(n)else{return false};
    if pid==0{return false}
    unsafe{
        let h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if h.is_null(){return GetLastError()==ERROR_INVALID_PARAMETER}
        let mut status=0;
        let ok=GetExitCodeProcess(h,&mut status)!=0;
        CloseHandle(h);
        ok&&status!=259
    }
}
#[cfg(not(windows))]
fn gone(_pid:u64)->bool{false}
pub(super) fn apply(st:&mut V,now:u64)->Result<()>{
    let tickets=st["tickets"].as_array_mut().ok_or(IO)?;
    for t in tickets.iter_mut(){
        if !matches!(text(&t["status"]),"waiting"|"granted")||!t["remoteJob"].is_null()||
            matches!(text(&t["phase"]),"staging"|"launching")||now.saturating_sub(num(&t["createdAt"]))<10000{continue}
        let mut pids=rows(&t["holderPids"]).iter().filter_map(V::as_u64).collect::<Vec<_>>();
        for k in ["childPid","holderPid"]{if let Some(p)=t[k].as_u64(){pids.push(p)}}
        if pids.is_empty()||!pids.into_iter().all(gone){continue}
        t["status"]=if t["status"]=="granted"{"released"}else{"cancelled"}.into();
        t["endedAt"]=now.into();
        t["endReason"]="요청한 프로세스 종료".into()
    }
    Ok(())
}
