use super::*;
pub(in crate::remote) fn isolate(cmd:&mut Command){
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.env_clear();
    for k in ["SystemRoot","WINDIR","USERPROFILE","HOME","SSH_AUTH_SOCK","TEMP","TMP","LOCALAPPDATA","APPDATA"]{
        if let Some(v)=env::var_os(k){cmd.env(k,v);}
    }
}
pub(in crate::remote) fn capture(mut cmd:Command,data:Option<Vec<u8>>,timeout:u64)->Result<String>{
    isolate(&mut cmd);
    run(cmd,data,timeout,65536,true)
}
pub(in crate::remote) fn prepared(cmd:Command,data:Option<Vec<u8>>,timeout:u64,limit:u64)->Result<String>{
    run(cmd,data,timeout,limit,false)
}
fn run(mut cmd:Command,data:Option<Vec<u8>>,timeout:u64,limit:u64,diagnose:bool)->Result<String>{
    let mut child=cmd.stdin(if data.is_some(){Stdio::piped()}else{Stdio::null()})
        .stdout(Stdio::piped()).stderr(if diagnose{Stdio::piped()}else{Stdio::null()})
        .spawn().map_err(|_|OFFLINE)?;
    let reason=child.stderr.take().map(|mut stderr|std::thread::spawn(move||{
        // Never return or log a raw authentication diagnostic.
        let mut bytes=Vec::new();
        let _=stderr.by_ref().take(8192).read_to_end(&mut bytes);
        let message=browse::diagnose_ssh_error(&String::from_utf8_lossy(&bytes)).1;
        bytes.fill(0);
        let _=std::io::copy(&mut stderr,&mut std::io::sink());
        message
    }));
    let stdout=child.stdout.take().ok_or(OFFLINE)?;
    let reader=std::thread::spawn(move||{
        let mut bytes=Vec::new();
        stdout.take(limit+1).read_to_end(&mut bytes).ok()?;
        (bytes.len()as u64<=limit).then_some(bytes)
    });
    if let Some(mut bytes)=data{
        let mut stdin=child.stdin.take().ok_or(OFFLINE)?;
        std::thread::spawn(move||{
            let _=stdin.write_all(&bytes);
            bytes.fill(0);
        });
    }
    let end=Instant::now()+Duration::from_secs(timeout+3);
    loop{
        if let Some(status)=child.try_wait().map_err(|_|OFFLINE)?{
            if !status.success(){
                let mut msg=reason.and_then(|r|r.join().ok()).unwrap_or(OFFLINE.1);
                // OpenSSH internal-sftp can send its shell refusal on stdout.
                if diagnose {
                    if let Some(mut bytes)=reader.join().ok().flatten(){
                        let (code,safe)=browse::diagnose_ssh_error(&String::from_utf8_lossy(&bytes));
                        bytes.fill(0);
                        if code=="sftp_only"{msg=safe}
                    }
                }
                return Err((OFFLINE.0,msg))
            }
            break
        }
        if Instant::now()>=end{
            // Only the dedicated command handle returned by this invocation.
            let _=child.kill();let _=child.wait();
            return Err((Code::GATEWAY_TIMEOUT,"원격 서버에서 제시간에 응답하지 않았습니다."))
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    let bytes=reader.join().ok().flatten().ok_or(OFFLINE)?;
    String::from_utf8(bytes).map_err(|_|OFFLINE)
}
