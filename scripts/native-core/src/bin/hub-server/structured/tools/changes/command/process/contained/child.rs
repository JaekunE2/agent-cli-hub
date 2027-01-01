use super::*;
use std::{os::windows::process::ExitStatusExt,process::ExitStatus};
use windows_sys::Win32::Foundation::{WAIT_OBJECT_0,WAIT_TIMEOUT};

pub(in super::super) struct ChildHandle{
    active:Option<(OwnedHandle,resources::Resources)>,
}

fn contained(process:HANDLE)->bool{
    let mut token=null_mut();
    if unsafe{OpenProcessToken(process,TOKEN_QUERY,&mut token)}==0{return false}
    let token=unsafe{OwnedHandle::from_raw_handle(token)};
    let (mut flag,mut len)=(0u32,0);
    let ok=unsafe{GetTokenInformation(token.as_raw_handle(),TokenIsAppContainer,
        (&mut flag as *mut u32).cast(),size_of::<u32>() as u32,&mut len)};
    ok!=0&&flag!=0
}

pub(super) fn resume(info:PROCESS_INFORMATION,files:resources::Resources,check:&dyn Fn()->Result<()>)->Result<ChildHandle>{
    let thread=unsafe{OwnedHandle::from_raw_handle(info.hThread)};
    let process=unsafe{OwnedHandle::from_raw_handle(info.hProcess)};
    let mut child=ChildHandle{active:Some((process,files))};
    let ready=if !contained(info.hProcess){Err(ISOLATION)}else{
        check().and_then(|()|{
            if unsafe{ResumeThread(thread.as_raw_handle())}==1{Ok(())}else{Err(ISOLATION)}
        })
    };
    drop(thread);
    if let Err(e)=ready{
        child.stop()?;
        return Err(e)
    }
    Ok(child)
}

impl ChildHandle{
    fn handle(&self)->Result<HANDLE>{
        Ok(self.active.as_ref().ok_or(FAILED)?.0.as_raw_handle())
    }
    fn finish(&mut self,exited:bool)->Result<()>{
        let (process,files)=self.active.take().ok_or(FAILED)?;
        drop(process);
        files.close(exited)
    }
    pub fn status(&mut self)->Result<Option<ExitStatus>>{
        let handle=self.handle()?;
        let wait=unsafe{WaitForSingleObject(handle,0)};
        if wait==WAIT_TIMEOUT{return Ok(None)}
        let mut code=0;
        let exited=wait==WAIT_OBJECT_0;
        let read=exited&&unsafe{GetExitCodeProcess(handle,&mut code)}!=0;
        self.finish(exited)?;
        if !read{return Err(FAILED)}
        Ok(Some(ExitStatus::from_raw(code)))
    }
    pub fn stop(&mut self)->Result<()>{
        // Only our exact approved child handle. No name, PID lookup or process-tree operation.
        let handle=self.handle()?;
        let mut wait=unsafe{WaitForSingleObject(handle,0)};
        if wait==WAIT_TIMEOUT{
            // Termination is asynchronous and may race natural exit. Only the wait is proof.
            unsafe{TerminateProcess(handle,1);}
            wait=unsafe{WaitForSingleObject(handle,5000)};
        }
        self.finish(wait==WAIT_OBJECT_0)
    }
}
