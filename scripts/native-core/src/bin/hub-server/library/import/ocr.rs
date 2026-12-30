use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
pub(super) fn run(image:&str)->Output{
    let Some(head)=image.get(..32).filter(|_|image.len()<=12<<20)else{return Err("이미지 크기를 확인하세요.".into())};
    let png=STANDARD.decode(head).map_err(|_|BAD)?;
    let size=|i:usize|u32::from_be_bytes(png[i..i+4].try_into().unwrap());
    if png.len()<24||!png.starts_with(b"\x89PNG\r\n\x1a\n")||!(1..=3200).contains(&size(16))||
        !(1..=3200).contains(&size(20))||STANDARD.decode(image).is_err(){
        return Err("3,200픽셀 이하의 PNG가 필요합니다.".into())
    }
    let result=recognize(image).ok_or("Windows 문자 인식과 설치 언어를 확인하세요.")?;
    if result.trim().is_empty(){return Err("이미지에서 텍스트를 찾지 못했습니다.".into())}
    Ok(json!({"text":result.trim()}))
}
#[cfg(not(windows))]
fn recognize(_: &str)->Option<String>{None}

#[cfg(windows)]
fn recognize(image:&str)->Option<String>{
    use std::{io::{Read,Write,Seek},process::{Command,Stdio},time::{Instant,Duration},os::windows::process::CommandExt};
    const SCRIPT:&str=include_str!(concat!(env!("CARGO_MANIFEST_DIR"),"/../../hub/wiki-ocr.ps1"));
    let exe=PathBuf::from(std::env::var_os("SystemRoot")?).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let mut input=tempfile::tempfile().ok()?;
    input.write_all(image.as_bytes()).ok()?;
    input.rewind().ok()?;
    let mut out=tempfile::tempfile().ok()?;
    let mut child=Command::new(exe).args(["-NoProfile","-NonInteractive","-Command",SCRIPT])
        .creation_flags(0x08000000).stdin(input).stdout(out.try_clone().ok()?).stderr(Stdio::null()).spawn().ok()?;
    let started=Instant::now();
    loop{
        match child.try_wait().ok()?{
            Some(status)=>{if !status.success(){return None}break},
            None if started.elapsed().as_secs()<45=>std::thread::sleep(Duration::from_millis(60)),
            _=>{if child.kill().is_ok(){let _=child.wait();}return None}
        }
    }
    if out.metadata().ok()?.len()>512<<10{return None}
    out.rewind().ok()?;
    let mut value=String::new();
    out.read_to_string(&mut value).ok()?;
    Some(value)
}
