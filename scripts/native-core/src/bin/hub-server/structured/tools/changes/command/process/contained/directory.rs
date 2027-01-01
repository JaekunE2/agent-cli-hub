use super::*;
use windows_sys::Win32::{Foundation::LocalFree,Security::{Authorization::*,Isolation::*},Storage::FileSystem::CreateDirectoryW};

#[cfg(test)]mod tests;

pub(super) struct Identity(pub PSID);
pub(super) struct Profile(pub(super) String);

impl Profile{
    // Only a successful creation gives us ownership. Never adopt an existing profile.
    // No Drop deletion: a closed process handle alone does not prove exit.
    pub(super) fn close(self)->bool{
        let wide_name=wide(&self.0);
        let name=wide_name.as_ptr();
        if unsafe{DeleteAppContainerProfile(name)}==0{return true}
        std::thread::sleep(std::time::Duration::from_millis(80));
        unsafe{DeleteAppContainerProfile(name)==0}
    }
}

pub(super) fn register()->Result<(Identity,Profile)>{
    #[cfg(test)]
    if std::env::var("CCD_TEST_REGISTERED_APPCONTAINER").as_deref()!=Ok("1"){return Err(ISOLATION)}
    let name=format!("agentclihub.task.{}",uuid()?);
    let label=wide("Agent CLI Hub");
    let mut sid=null_mut();
    let hr=unsafe{CreateAppContainerProfile(wide(&name).as_ptr(),label.as_ptr(),label.as_ptr(),null(),0,&mut sid)};
    if hr!=0{return Err((Code::FORBIDDEN,"Windows AppContainer 임시 프로필을 만들 수 없어 실행을 차단했습니다."))}
    let owned=Profile(name);
    if sid.is_null(){return Err(if owned.close(){ISOLATION}else{resources::CLEANUP})}
    Ok((Identity(sid),owned))
}
impl Drop for Identity{
    fn drop(&mut self){unsafe{FreeSid(self.0);}}
}
struct Local(*mut std::ffi::c_void);
impl Drop for Local{
    fn drop(&mut self){unsafe{LocalFree(self.0);}}
}

impl Identity{
    fn sid(&self)->Option<String>{
        let mut ptr=null_mut();
        if unsafe{ConvertSidToStringSidW(self.0,&mut ptr)}==0{return None}
        let _sid=Local(ptr.cast());
        let n=(0..256).find(|&i|unsafe{*ptr.add(i)}==0)?;
        String::from_utf16(unsafe{std::slice::from_raw_parts(ptr,n)}).ok()
    }
    pub fn workspace(&self,dir:&Path,inputs:&inputs::Inputs)->Option<()>{
        let sid=self.sid()?;
        // Only this new staging directory receives the package SID and low integrity label.
        let sddl=wide(&format!("D:P(A;OICI;FA;;;OW)(A;OICI;FA;;;SY)(A;OICI;0x1201bf;;;{sid})S:(ML;OICI;NW;;;LW)"));
        let mut descriptor=null_mut();
        if unsafe{ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.as_ptr(),1,&mut descriptor,null_mut())}==0{return None}
        let _descriptor=Local(descriptor);
        let attrs=SECURITY_ATTRIBUTES{nLength:size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor:descriptor,bInheritHandle:0};
        if unsafe{CreateDirectoryW(wide(dir.to_str()?).as_ptr(),&attrs)}==0{return None}
        for (relative,data) in inputs{
            let path=dir.join(relative);
            std::fs::create_dir_all(path.parent()?).ok()?;
            std::fs::OpenOptions::new().write(true).create_new(true).open(path)
                .and_then(|mut f|std::io::Write::write_all(&mut f,data)).ok()?;
        }
        Some(())
    }
}
