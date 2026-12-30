use super::*;
use std::{fs::OpenOptions,io::{Read,Write},path::Path,process::{Command,Stdio}};
const DETACHED_FLAGS:u32=0x208;
#[cfg(windows)]
const BREAKAWAY_DETACHED_FLAGS:u32=0x0100_0208;
fn log(id:&str)->Result<PathBuf>{
    if id.is_empty()||!id.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'){return Err("잘못된 GPU 예약 ID".into())}
    let root=env::var_os("LOCALAPPDATA").map(PathBuf::from).filter(|p|p.is_absolute()).ok_or("로컬 로그 폴더가 없습니다.")?;
    let dir=root.join("Agent CLI Hub").join("gpu-logs");
    std::fs::create_dir_all(&dir).map_err(|_|"로그 폴더를 만들 수 없습니다.")?;
    Ok(dir.join(format!("{id}.log")))
}
fn exit_path(log_path:&Path)->PathBuf{
    let mut s=log_path.as_os_str().to_owned();
    s.push(".exit");
    PathBuf::from(s)
}
fn build_cmd(a:&Args,t:&V,id:&str,log_file:Option<&std::fs::File>,_flags:u32)->Result<Command>{
    let mut cmd=Command::new(a.pos(2));
    cmd.args(&a.words[3..]).env("CUDA_VISIBLE_DEVICES",t["gpuIndex"].to_string())
        .env("CCD_GPU_TICKET",id).env("PYTHONUNBUFFERED","1")
        .env_remove("CCD_TOKEN").env_remove("NoDefaultCurrentDirectoryInExePath");
    if let Some(f)=log_file{
        let out=f.try_clone().map_err(|_|"로그를 설정하지 못했습니다.")?;
        let err=f.try_clone().map_err(|_|"로그를 설정하지 못했습니다.")?;
        cmd.stdin(Stdio::null()).stdout(out).stderr(err);
        #[cfg(windows)]{
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(_flags);
        }
    }
    Ok(cmd)
}
fn spawn_child(a:&Args,t:&V,id:&str,log_file:Option<&std::fs::File>)->Result<std::process::Child>{
    #[cfg(windows)]
    if log_file.is_some(){
        let mut cmd=build_cmd(a,t,id,log_file,BREAKAWAY_DETACHED_FLAGS)?;
        return match cmd.spawn(){
            Ok(child)=>Ok(child),
            Err(e) if e.kind()==std::io::ErrorKind::PermissionDenied=>{
                build_cmd(a,t,id,log_file,DETACHED_FLAGS)?.spawn()
                    .map_err(|_|"GPU 작업 프로그램을 실행할 수 없습니다.".into())
            }
            Err(_)=>Err("GPU 작업 프로그램을 실행할 수 없습니다.".into())
        };
    }
    build_cmd(a,t,id,log_file,DETACHED_FLAGS)?.spawn()
        .map_err(|_|"GPU 작업 프로그램을 실행할 수 없습니다.".into())
}
pub(super) async fn run(c:&Client,a:&Args,t:&V)->Result<i32>{
    let id=text(&t["id"]);
    let mut tail=None;
    let mut log_path=None;
    let mut log_file=None;
    let detached=!a.has("foreground");
    if detached{
        let path=log(id)?;
        let file=OpenOptions::new().create_new(true).write(true).open(&path).map_err(|_|"작업 로그를 생성할 수 없습니다.")?;
        let input=std::fs::File::open(&path).map_err(|_|"로그를 열 수 없습니다.")?;
        eprintln!("[gpu] {}",path.display());
        tail=Some(input);
        log_file=Some(file);
        log_path=Some(path);
    }
    let mut child=spawn_child(a,t,id,log_file.as_ref())?;
    drop(log_file);
    let mut beat=None;
    loop{
        if beat.is_none_or(|at:std::time::Instant|at.elapsed().as_secs()>=30){
            let res=c.post("/api/gpu/heartbeat",json!({"id":id,"childPid":child.id(),"detached":detached})).await;
            if res.is_err(){eprintln!("[gpu] {id} · 상태 갱신 대기 중")}
            beat=Some(std::time::Instant::now())
        }
        let done=child.try_wait().ok().flatten();
        if let Some(f)=tail.as_mut(){
            let mut buf=[0;8192];
            while let Ok(n)=f.read(&mut buf){
                if n==0||std::io::stdout().write_all(&buf[..n]).is_err(){break}
            }
        }
        if let Some(status)=done{
            let code=status.code().unwrap_or(1);
            if let Some(path)=log_path.as_deref(){
                if let Err(e)=std::fs::write(exit_path(path),format!("{code}\n")){
                    eprintln!("[gpu] {id} · 종료 코드 저장 실패: {e}");
                }
            }
            return Ok(code)
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn log_rejects_invalid_ids(){
        for id in ["","..","a/b","a\\b","../escape","bad id","a.b"]{
            assert!(log(id).is_err(),"expected error for id {id:?}");
        }
    }
    #[test]
    fn exit_path_appends_exit_suffix(){
        let p=PathBuf::from("gpu-logs").join("gpu-test-1.log");
        assert_eq!(exit_path(&p),PathBuf::from("gpu-logs").join("gpu-test-1.log.exit"));
    }
}
