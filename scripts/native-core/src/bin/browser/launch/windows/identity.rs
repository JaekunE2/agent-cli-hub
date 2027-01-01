use super::*;
use std::os::windows::process::CommandExt;
use windows_sys::Win32::Foundation::LocalFree;

#[link(name="shell32")]
extern "system"{
    fn CommandLineToArgvW(line:*const u16,count:*mut i32)->*mut *mut u16;
}

fn arguments(line:&str)->Option<Vec<String>>{
    if line.is_empty()||line.contains('\0'){return None}
    let wide:Vec<u16>=line.encode_utf16().chain([0]).collect();
    let mut n=0;
    // Windows splits Chromium's quoted paths. The returned argument block is one LocalAlloc allocation.
    unsafe{
        let ptr=CommandLineToArgvW(wide.as_ptr(),&mut n);
        if ptr.is_null(){return None}
        let result=std::slice::from_raw_parts(ptr,n as usize).iter().map(|&word|{
            let mut len=0;
            while *word.add(len)!=0{len+=1}
            String::from_utf16(std::slice::from_raw_parts(word,len)).ok()
        }).collect();
        LocalFree(ptr.cast());
        result
    }
}

fn exact(info:&V,exe:&str,mut expected:Vec<String>)->bool{
    if !info["ExecutablePath"].as_str().is_some_and(|v|v.eq_ignore_ascii_case(exe)){return false}
    let Some(mut args)=info["CommandLine"].as_str().and_then(arguments) else{return false};
    if !args.first().is_some_and(|v|v.eq_ignore_ascii_case(exe)){return false}
    // Recognize the browser's own handoff. Never add this switch to our launch.
    expected.push("--do-not-de-elevate".into());
    expected.sort();
    args[1..].sort();
    args[1..]==expected
}

pub(super) async fn matches(parent:u32,pid:u32,cmd:&Command)->bool{
    let Some(system)=env::var_os("SystemRoot") else{return false};
    let Some(exe)=cmd.get_program().to_str() else{return false};
    let Some(args)=cmd.get_args().map(|v|v.to_str().map(str::to_owned)).collect::<Option<Vec<_>>>() else{return false};
    let query=tokio::task::spawn_blocking(move||{
        let script=format!(r#"$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$p=Get-CimInstance Win32_Process -Filter 'ProcessId={pid} AND ParentProcessId={parent}' -OperationTimeoutSec 3
$p | Select-Object ExecutablePath,CommandLine | ConvertTo-Json -Compress"#);
        let out=Command::new(PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe"))
            .args(["-NoProfile","-NonInteractive","-Command",&script])
            .creation_flags(0x08000000).output().ok()?;
        if !out.status.success(){return None}
        serde_json::from_slice::<V>(&out.stdout).ok()
    });
    let Ok(Ok(Some(info)))=timeout(Duration::from_secs(6),query).await else{return false};
    exact(&info,exe,args)
}

#[cfg(test)] mod tests;
