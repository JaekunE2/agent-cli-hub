use super::*;

pub(super) const CLEANUP:Fail=(Code::INTERNAL_SERVER_ERROR,
    "Windows 격리 작업의 임시 폴더 또는 프로필을 정리하지 못했습니다. 다시 실행하기 전에 확인하세요.");
const RETAINED:Fail=(Code::INTERNAL_SERVER_ERROR,
    "Windows 격리 명령의 종료를 확인할 수 없어 임시 폴더와 프로필을 보존했습니다. 다시 실행하기 전에 확인하세요.");

pub(super) struct Resources{
    scratch:Option<tempfile::TempDir>,
    profile:Option<directory::Profile>,
}

impl Resources{
    pub fn new(profile:Option<directory::Profile>)->Self{Self{scratch:None,profile}}
    pub fn workspace(&mut self,identity:&directory::Identity,inputs:&inputs::Inputs)->Result<PathBuf>{
        let mut dir=tempfile::Builder::new().prefix("hub-acl-").tempdir().map_err(|_|ISOLATION)?;
        // Losing the process handle, including during unwind, is not proof of exit.
        dir.disable_cleanup(true);
        let path=dir.path().join("work");
        self.scratch=Some(dir);
        identity.workspace(&path,inputs).ok_or(ISOLATION)?;
        if let Some(profile)=&self.profile{
            let temp=path.join("Packages").join(&profile.0).join("AC").join("Temp");
            std::fs::create_dir_all(temp).map_err(|_|ISOLATION)?;
        }
        Ok(path)
    }
    pub fn close(self,confirmed:bool)->Result<()>{
        let Self{scratch,profile}=self;
        release(confirmed,||scratch.is_none_or(|dir|dir.close().is_ok()),
            ||profile.is_none_or(directory::Profile::close))
    }
}

fn release(confirmed:bool,files:impl FnOnce()->bool,profile:impl FnOnce()->bool)->Result<()>{
    if !confirmed{return Err(RETAINED)}
    let files_ok=files();
    let profile_ok=profile();
    if files_ok&&profile_ok{Ok(())}else{Err(CLEANUP)}
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn unconfirmed_exit_preserves_both_resources(){
        assert_eq!(release(false,||panic!("removed files"),||panic!("removed profile")),Err(RETAINED));
    }
    #[test]
    fn confirmed_exit_reports_either_cleanup_failure_and_attempts_both(){
        for (files,profile) in [(false,false),(false,true),(true,false),(true,true)]{
            let called=std::cell::RefCell::new(Vec::new());
            let result=release(true,||{called.borrow_mut().push(1);files},
                ||{called.borrow_mut().push(2);profile});
            assert_eq!(called.into_inner(),vec![1,2]);
            assert_eq!(result,if files&&profile{Ok(())}else{Err(CLEANUP)});
        }
    }
}
