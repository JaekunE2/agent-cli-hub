use super::*;
use std::{io::Write,process::{Command,Stdio}};

pub(super) async fn run(c:&Client)->Result<()>{
    if !c.local_primary(){return Err("로컬 기본 Hub에서만 사용할 수 있습니다.".into())}
    let script=PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("local-ui.cjs");
    let ticket=c.post("/api/auth/launch",json!({})).await?;
    let code=ticket["launch"].as_str().filter(|s|s.len()==64&&s.bytes().all(|x|x.is_ascii_hexdigit()))
        .ok_or("로컬 창 연결 실패")?;
    let check=env::var("HUB_UI_CHECK").as_deref()==Ok("1");
    let mut command=Command::new("node");
    if !check{command.stdout(Stdio::piped());}
    #[cfg(windows)] {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child=command.arg(script).stdin(Stdio::piped())
        .env_remove("CCD_TOKEN").env_remove("NODE_OPTIONS").env_remove("DEBUG")
        .spawn().map_err(|_|"Node.js 실행 실패")?;
    child.stdin.take().ok_or("입력 연결 실패")?.write_all(code.as_bytes()).map_err(|_|"창 연결 실패")?;
    if let Some(stdout)=child.stdout.take(){
        use std::io::{BufRead,BufReader};
        let mut line=String::new();
        if BufReader::new(stdout).read_line(&mut line).is_ok()&&line.starts_with("Local UI ready."){
            println!("{}",line.trim());
            return Ok(())
        }
        return Err("개발 화면을 불러오지 못했습니다.".into())
    }
    if child.wait().is_ok_and(|s|s.success()){Ok(())}else{Err("개발 창 실행 실패".into())}
}