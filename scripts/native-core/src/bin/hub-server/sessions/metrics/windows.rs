use super::{HashMap,Reading};
use windows_sys::Win32::{Foundation::*,System::{
    Diagnostics::ToolHelp::*,Threading::*,ProcessStatus::*,SystemInformation::*
}};
use std::mem::size_of;

struct Handle(HANDLE);
impl Drop for Handle{
    fn drop(&mut self){unsafe{CloseHandle(self.0);}}
}
pub(crate) fn processes()->Option<HashMap<u32,Vec<u32>>>{
    graph(None)
}
pub(super) fn graph(mut names:Option<&mut HashMap<u32,String>>)->Option<HashMap<u32,Vec<u32>>>{
    let mut children=HashMap::<u32,Vec<u32>>::new();
    unsafe{
        let handle=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
        if handle==INVALID_HANDLE_VALUE{return None}
        let snap=Handle(handle);
        let mut p=PROCESSENTRY32W::default();
        p.dwSize=size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap.0,&mut p)==0{return None}
        loop{
            if p.th32ProcessID!=0{children.entry(p.th32ParentProcessID).or_default().push(p.th32ProcessID)}
            if let Some(names)=names.as_mut(){
                let n=&p.szExeFile;
                let end=n.iter().position(|c|*c==0).unwrap_or(n.len());
                names.insert(p.th32ProcessID,String::from_utf16_lossy(&n[..end]));
            }
            if Process32NextW(snap.0,&mut p)==0{break}
        }
    }
    Some(children)
}
pub(super) fn memory()->Option<(u64,u64)>{
    let mut m=MEMORYSTATUSEX::default();
    m.dwLength=size_of::<MEMORYSTATUSEX>() as u32;
    if unsafe{GlobalMemoryStatusEx(&mut m)}==0{return None}
    Some((m.ullTotalPhys,m.ullTotalPhys.saturating_sub(m.ullAvailPhys)))
}
fn ticks(t:FILETIME)->u64{(t.dwHighDateTime as u64)<<32|t.dwLowDateTime as u64}
pub(crate) fn time(pid:u32)->Option<(u64,u64)>{
    let v=read(pid,false)?;
    Some((v.born,v.cpu))
}
pub(super) fn image(pid:u32)->Option<String>{
    let mut path=[0u16;2048];
    let mut n=path.len() as u32;
    unsafe{
        let h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if h.is_null(){return None}
        let h=Handle(h);
        if QueryFullProcessImageNameW(h.0,PROCESS_NAME_WIN32,path.as_mut_ptr(),&mut n)==0{return None}
    }
    String::from_utf16(path.get(..n as usize)?).ok()
}
pub(super) fn sample(pid:u32)->Option<Reading>{read(pid,true)}
fn read(pid:u32,resources:bool)->Option<Reading>{
    unsafe{
        let h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if h.is_null(){return None}
        let h=Handle(h);
        let mut start=FILETIME::default();
        let mut exit=FILETIME::default();
        let mut user=FILETIME::default();
        let mut kernel=FILETIME::default();
        if GetProcessTimes(h.0,&mut start,&mut exit,&mut kernel,&mut user)==0||ticks(exit)!=0{return None}
        if !resources{return Some(Reading{born:ticks(start),cpu:ticks(kernel)+ticks(user),ram:0,disk:0})}
        let mut mem=PROCESS_MEMORY_COUNTERS::default();
        let cb=size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        if K32GetProcessMemoryInfo(h.0,&mut mem,cb)==0{return None}
        let mut io=IO_COUNTERS::default();
        GetProcessIoCounters(h.0,&mut io);
        Some(Reading{born:ticks(start),cpu:ticks(kernel)+ticks(user),ram:mem.WorkingSetSize as u64,
            disk:io.ReadTransferCount.saturating_add(io.WriteTransferCount)})
    }
}
