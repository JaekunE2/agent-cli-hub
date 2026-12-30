use std::{env,path::Path};
type Error=Box<dyn std::error::Error+Send+Sync>;

// Never send credentials to a listener identified only by its port.
pub fn existing(exe:&Path,port:u16)->Result<Option<u32>,Error>{
    let pid=if let Ok(value)=env::var("CCD_PTY_PID"){
        value.parse::<u32>()?
    }else if port==0{
        return Ok(None)
    }else{
        // An available port needs no process inspection and no network probe.
        match std::net::TcpListener::bind(("127.0.0.1",port)){
            Ok(_)=>return Ok(None),
            Err(e) if e.kind()==std::io::ErrorKind::AddrInUse=>owner(port)?,
            Err(e)=>return Err(e.into()),
        }
    };
    if pid==0||port==0{return Err("Invalid PTY identity".into())}
    super::verify::process(exe,port,pid,false,false)?;
    Ok(Some(pid))
}

#[cfg(windows)]
fn owner(port:u16)->Result<u32,Error>{
    use std::{process::Command,os::windows::process::CommandExt};
    let system=env::var_os("SystemRoot").ok_or("Windows directory unavailable")?;
    let out=Command::new(Path::new(&system).join("System32/WindowsPowerShell/v1.0/powershell.exe"))
        .args(["-NoProfile","-NonInteractive","-Command",
            "(Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $env:CCD_VERIFY_PORT -State Listen -ErrorAction Stop).OwningProcess"])
        .env("CCD_VERIFY_PORT",port.to_string())
        .creation_flags(0x08000000).output()?;
    if !out.status.success(){return Err("Cannot inspect PTY listener".into())}
    Ok(String::from_utf8(out.stdout)?.trim().parse()?)
}
#[cfg(not(windows))]
fn owner(_:u16)->Result<u32,Error>{Err("Cannot verify PTY process".into())}
