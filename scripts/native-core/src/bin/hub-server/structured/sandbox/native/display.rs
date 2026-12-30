use super::*;
use std::{io::Write,sync::atomic::{AtomicBool,Ordering}};

const SOURCE:&str=include_str!(concat!(env!("CARGO_MANIFEST_DIR"),"/../../hub/sandbox-desktop-input.cs"));
const SCRIPT:&str=include_str!(concat!(env!("CARGO_MANIFEST_DIR"),"/../../hub/sandbox-desktop-guest.ps1"));

pub fn start(id:&str,dir:tempfile::TempDir)->Result<Arc<AtomicBool>>{
    let guest=format!(r"C:\HubDesktop-{}",uuid()?);
    // The command refers only to the bundled script. Input is read as JSON in the guest.
    let mut f=std::fs::File::create_new(dir.path().join("guest.ps1")).map_err(|_|IO)?;
    write!(f,"\u{feff}$ErrorActionPreference='Stop'\nAdd-Type -TypeDefinition @'\n{SOURCE}\n'@\n$bridge='{guest}'\n{SCRIPT}").map_err(|_|IO)?;
    drop(f);
    transport::share(id,&dir,&guest)?;
    let cmd=format!(r"powershell.exe -NoProfile -NonInteractive -File {guest}\guest.ps1");
    let mut child=transport::guest(id,&cmd)?;
    let closed=Arc::new(AtomicBool::new(false));
    let flag=closed.clone();
    std::thread::spawn(move||{
        let _=child.wait();
        flag.store(true,Ordering::Release);
        drop(dir);
    });
    Ok(closed)
}
