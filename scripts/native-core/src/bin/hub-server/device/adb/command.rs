use super::*;
use std::{env,io::Read,path::PathBuf,process::{Command,Stdio},time::{Duration,Instant}};
const MISSING:&str="Android SDK Platform-Tools(adb)를 설치한 뒤 테스트 기기를 다시 여세요.";
fn binary()->Result<PathBuf>{
    let name=if cfg!(windows){"adb.exe"}else{"adb"};
    let folder=|key:&str|env::var_os(key).map(PathBuf::from);
    let sdk=[folder("ANDROID_HOME"),folder("ANDROID_SDK_ROOT"),
        folder("ProgramFiles(x86)").map(|p|p.join("Android/android-sdk")),
        folder("LOCALAPPDATA").map(|p|p.join("Android/SDK"))];
    let path=env::var_os("PATH").unwrap_or_default();
    sdk.into_iter().flatten().map(|p|p.join("platform-tools")).chain(env::split_paths(&path))
        .filter(|p|p.is_absolute()).map(|p|p.join(name))
        .find(|p|crate::history::files::plain(p).is_some_and(|m|m.is_file())).ok_or(MISSING)
}
pub(in crate::device) fn run(args:&[&str])->Result<Vec<u8>>{
    let exe=binary()?;
    let mut cmd=Command::new(&exe);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.current_dir(exe.parent().ok_or(MISSING)?).env_clear();
    for key in ["SystemRoot","WINDIR","USERPROFILE","LOCALAPPDATA","HOME","TEMP","TMP","ANDROID_USER_HOME","ADB_VENDOR_KEYS"]{
        if let Some(value)=env::var_os(key){cmd.env(key,value);}
    }
    let mut child=cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_|OFFLINE)?;
    let pipe=child.stdout.take().ok_or(OFFLINE)?;
    let (tx,rx)=std::sync::mpsc::sync_channel(1);
    let limit=if args.get(2)==Some(&"exec-out"){16*1024*1024}else{64*1024};
    std::thread::spawn(move||{
        let mut bytes=vec![];
        if pipe.take(limit+1).read_to_end(&mut bytes).is_ok()&&bytes.len()<=limit as usize{let _=tx.send(bytes);}
    });
    let deadline=Instant::now()+Duration::from_secs(6);
    let read=rx.recv_timeout(Duration::from_secs(6));
    while Instant::now()<deadline{
        if let Ok(Some(status))=child.try_wait(){
            return if status.success(){read.map_err(|_|OFFLINE)}else{Err(OFFLINE)}
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    let _=child.kill();let _=child.wait();
    Err(OFFLINE)
}
