use super::*;
use std::{process::Command,time::{Duration,Instant}};

pub(super) fn wait(mut cmd:Command,timeout:Duration)->Result<(),Fail>{
    let mut child=cmd.spawn().map_err(|_|bad("setup.ps1을 시작할 수 없습니다."))?;
    let started=Instant::now();
    loop{
        let error=match child.try_wait(){
            Ok(Some(status)) if status.success()=>return Ok(()),
            Ok(Some(status))=>return Err(bad(&format!("setup.ps1 실패 (exit {})",status.code().unwrap_or(-1)))),
            Ok(None) if started.elapsed()<timeout=>{
                std::thread::sleep(Duration::from_millis(75));
                continue
            },
            Ok(None)=>"setup.ps1 실행 시간이 초과되었습니다.",
            Err(_)=>"setup.ps1 실행 상태를 확인할 수 없습니다."
        };
        // Only the child handle returned by the exact command we launched. Never use PID or tree lookup.
        if child.kill().is_err()&&child.try_wait().ok().flatten().is_none(){
            return Err(bad("setup.ps1 종료를 확인할 수 없습니다."))
        }
        child.wait().map_err(|_|bad("setup.ps1 종료를 확인할 수 없습니다."))?;
        return Err(bad(error))
    }
}
