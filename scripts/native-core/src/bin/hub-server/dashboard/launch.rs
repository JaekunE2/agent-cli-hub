use super::*;
use std::{path::PathBuf,process::{Command,Stdio}};

pub fn entry(cfg:&V)->Option<PathBuf>{
    let exe=env::current_exe().ok()?.with_file_name("ai-usage.exe");
    let dir=env::var_os("CCD_USAGE_DIR").filter(|p|!p.is_empty()).map(PathBuf::from)
        .or_else(||cfg["usageDir"].as_str().filter(|p|!p.is_empty()).map(PathBuf::from));
    if let Some(custom)=dir{
        if custom.canonicalize().ok()?!=exe.parent()?.with_file_name("ai-usage").canonicalize().ok()?{return None}
    }
    exe.is_file().then_some(exe)
}
impl Service{
    pub(super) async fn start(&self,automatic:bool)->V{
        let mut lock=self.pending.lock().await;
        if automatic&&lock.is_some_and(|t|t.elapsed()<Duration::from_secs(120)){return V::Null}
        let state=self.usage.health(!automatic).await;
        let url=&self.usage.base;
        if state["ok"]==true{return json!({"ok":true,"alreadyRunning":true,"url":url})}
        let Some(exe)=self.entry.as_ref().filter(|_|self.usage.local&&state["state"]=="offline") else{
            return json!({"ok":false,"error":"로컬 사용량 서버의 종료를 확인할 수 없습니다."})
        };
        *lock=Some(Instant::now());
        let mut cmd=Command::new(exe);
        #[cfg(windows)]{
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let port=reqwest::Url::parse(url).unwrap().port_or_known_default().unwrap();
        let Ok(mut child)=cmd.env("PORT",port.to_string()).env("HOST","127.0.0.1").env("SHARE_MODE","0")
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()
            else{return json!({"ok":false,"error":"사용량 서버를 시작할 수 없습니다."})};
        let start=Instant::now();
        while start.elapsed()<Duration::from_secs(6){
            tokio::time::sleep(Duration::from_millis(250)).await;
            if child.try_wait().ok().flatten().is_some(){break}
            if self.usage.health(true).await["ok"]==true{
                self.usage.invalidate();
                return json!({"ok":true,"started":true,"url":url})
            }
        }
        json!({"ok":false,"error":"사용량 서버의 응답을 확인하지 못했습니다."})
    }
}
