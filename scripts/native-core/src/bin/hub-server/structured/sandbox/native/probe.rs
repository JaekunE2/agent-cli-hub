use super::*;
use std::io::{Write,Seek};
const FAILED:Fail=(Code::CONFLICT,"Sandbox 통신을 확인할 수 없습니다. Windows 창을 먼저 여세요.");

pub(super) fn run(id:&str)->Result<u64>{
    let started=Instant::now();
    let dir=tempfile::Builder::new().prefix("hub-probe-").tempdir().map_err(|_|IO)?;
    let nonce=uuid()?;
    let guest=format!(r"C:\HubProbe-{nonce}");
    let mut req=std::fs::File::create_new(dir.path().join("request.txt")).map_err(|_|IO)?;
    req.write_all(nonce.as_bytes()).map_err(|_|IO)?;
    drop(req);
    let mut file=std::fs::OpenOptions::new().create_new(true).read(true).write(true)
        .open(dir.path().join("response.txt")).map_err(|_|IO)?;
    transport::share(id,&dir,&guest)?;
    let command=format!(r#"powershell.exe -NoProfile -NonInteractive -Command "if ([IO.File]::ReadAllText('{guest}\request.txt') -cne '{nonce}'){{exit 2}};[IO.File]::WriteAllText('{guest}\response.txt','{nonce}')""#);
    let raw=transport::call(&["exec","--id",id,"--command",&command,"--run-as","ExistingLogin","--raw"],20)?;
    if transport::json(&raw)?["ExitCode"]!=0{return Err(FAILED)}
    file.rewind().map_err(|_|FAILED)?;
    let mut data=vec![];
    file.take(37).read_to_end(&mut data).map_err(|_|FAILED)?;
    if data!=nonce.as_bytes(){return Err(FAILED)}
    Ok(started.elapsed().as_millis() as u64)
}
