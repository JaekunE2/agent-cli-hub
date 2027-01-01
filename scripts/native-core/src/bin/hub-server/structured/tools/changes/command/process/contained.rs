use super::*;
use std::{os::windows::io::{AsRawHandle,FromRawHandle,OwnedHandle},ptr::{null,null_mut}};
use windows_sys::Win32::{Foundation::HANDLE,Security::*,System::Threading::*};

mod directory;
mod attributes;
mod args;
mod child;
mod resources;
pub(super) use child::ChildHandle;
#[cfg(test)]mod tests;

const UNAVAILABLE:Fail=(Code::FORBIDDEN,"Windows AppContainer에서 명령을 시작하지 못했습니다. (Windows 오류 2)");

fn wide(s:&str)->Vec<u16>{s.encode_utf16().chain([0]).collect()}

pub(super) fn launch(exe:&Path,args:&[&str],inputs:&inputs::Inputs,out:&File,err:&File,
    check:&dyn Fn()->Result<()>)->Result<ChildHandle>{
    let (sid,profile)=directory::register()?;
    start(exe,args,inputs,out,err,sid,Some(profile),check)
}

fn start(exe:&Path,args:&[&str],inputs:&inputs::Inputs,out:&File,err:&File,
    identity:directory::Identity,profile:Option<directory::Profile>,check:&dyn Fn()->Result<()>)->Result<ChildHandle>{
    let mut files=resources::Resources::new(profile);
    match create(exe,args,inputs,out,err,&identity,&mut files,check){
        Ok(process)=>child::resume(process,files,check),
        Err(e)=>{
            // CreateProcessW never succeeded. There is no child to wait for.
            files.close(true)?;
            Err(e)
        }
    }
}

fn create(exe:&Path,args:&[&str],inputs:&inputs::Inputs,out:&File,err:&File,
    identity:&directory::Identity,files:&mut resources::Resources,check:&dyn Fn()->Result<()>)->Result<PROCESS_INFORMATION>{
    let work=files.workspace(identity,inputs)?;
    let mut cmd=args::line(exe,args).ok_or(ISOLATION)?;
    let work=work.to_str().ok_or(ISOLATION)?;
    let env=args::env(work).ok_or(ISOLATION)?;
    let caps=SECURITY_CAPABILITIES{AppContainerSid:identity.0,..Default::default()};
    let inherit=|f:&File|attributes::inherit(f).ok_or(ISOLATION);
    let input=inherit(&tempfile::tempfile().map_err(|_|ISOLATION)?)?;
    let stdout=inherit(out)?;
    let stderr=inherit(err)?;
    let handles=[input.as_raw_handle(),stdout.as_raw_handle(),stderr.as_raw_handle()];
    let mut attrs=attributes::Attributes::new(&caps,&handles).ok_or(ISOLATION)?;
    let mut start=STARTUPINFOEXW::default();
    start.StartupInfo.cb=size_of::<STARTUPINFOEXW>() as u32;
    start.StartupInfo.dwFlags=STARTF_USESTDHANDLES;
    start.StartupInfo.hStdInput=handles[0];
    start.StartupInfo.hStdOutput=handles[1];
    start.StartupInfo.hStdError=handles[2];
    start.lpAttributeList=attrs.ptr();
    // Do not create a console host under the no-child policy. Stdio stays on the explicit handles.
    let flags=DETACHED_PROCESS|CREATE_UNICODE_ENVIRONMENT|EXTENDED_STARTUPINFO_PRESENT|CREATE_SUSPENDED;
    let mut process=PROCESS_INFORMATION::default();
    // Attribute values and only the three explicitly inherited handles live through CreateProcessW.
    let app=wide(exe.to_str().ok_or(ISOLATION)?);
    let dir=wide(work);
    check()?;
    let ok=unsafe{CreateProcessW(app.as_ptr(),cmd.as_mut_ptr(),null(),null(),1,
        flags,env.as_ptr().cast(),dir.as_ptr(),&start.StartupInfo,&mut process)};
    if ok==0{
        let missing=std::io::Error::last_os_error().raw_os_error()==Some(2);
        return Err(if missing && exe.is_file(){UNAVAILABLE}else{ISOLATION})
    }
    Ok(process)
}
