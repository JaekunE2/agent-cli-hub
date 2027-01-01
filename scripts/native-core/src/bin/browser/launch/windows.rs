use super::*;
use std::os::windows::io::{AsRawHandle,FromRawHandle,OwnedHandle};
use windows_sys::Win32::{Foundation::{FILETIME,WAIT_OBJECT_0},System::Threading::*};
mod identity;
mod tcp;

pub(super) struct Owner{pid:u32,handle:OwnedHandle}
impl Owner{
    pub(super) fn exited(&self)->bool{
        // The handle remains bound to this process even after PID reuse.
        unsafe{WaitForSingleObject(self.handle.as_raw_handle(),0)==WAIT_OBJECT_0}
    }
}
fn times(process:&impl AsRawHandle)->Option<(u64,u64)>{
    let (mut start,mut exit,mut kernel,mut user)=Default::default();
    // Both handles grant query access. All output buffers are live FILETIMEs.
    if unsafe{GetProcessTimes(process.as_raw_handle(),&mut start,&mut exit,&mut kernel,&mut user)}==0{return None}
    let ticks=|v:FILETIME|(v.dwHighDateTime as u64)<<32|v.dwLowDateTime as u64;
    Some((ticks(start),ticks(exit)))
}
impl Process{
    pub(super) async fn ready(&mut self,cmd:&Command,port:u16,relaunched:bool)->Result<bool>{
        let Some(pid)=tcp::owner(port,None) else{return Ok(false)};
        if let Some(owner)=&self.replacement{
            return if pid==owner.pid&&!owner.exited(){Ok(true)}else{Err(ERROR)}
        }
        if !relaunched{return Ok(pid==self.child.id())}
        let parent=self.child.id();
        if pid==parent{return Err(ERROR)}
        // Pin the listener before inspecting its identity. Never request terminate rights.
        let raw=unsafe{OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION|PROCESS_SYNCHRONIZE,0,pid)};
        if raw.is_null(){return Err(ERROR)}
        let owner=Owner{pid,handle:unsafe{OwnedHandle::from_raw_handle(raw)}};
        let (start,exit)=times(&self.child).ok_or(ERROR)?;
        let (born,ended)=times(&owner.handle).ok_or(ERROR)?;
        if start==0||!(start..=exit).contains(&born)||ended!=0{return Err(ERROR)}
        if !identity::matches(parent,pid,cmd).await||owner.exited()||tcp::owner(port,None)!=Some(pid){return Err(ERROR)}
        self.replacement=Some(owner);
        Ok(true)
    }
    pub(super) fn owns(&mut self,port:u16,ws:&WebSocket)->bool{
        let MaybeTlsStream::Plain(stream)=ws.get_ref() else{return false};
        let Ok(client)=stream.local_addr() else{return false};
        let pid=self.replacement.as_ref().map_or(self.child.id(),|o|o.pid);
        tcp::owner(port,Some(client.port()))==Some(pid)&&!self.exited()
    }
}
