use super::*;
#[cfg(not(test))]
use std::{process::Command,time::Duration};
#[cfg(not(test))] mod process;
#[cfg(test)]
pub(super) async fn call(_:&Site,_:&str,_:Option<&V>)->Option<Fetch<Page>>{None}
#[cfg(not(test))]
pub(super) async fn call(s:&Site,path:&str,body:Option<&V>)->Option<Fetch<Page>>{
    let exe=if cfg!(windows){"gh.exe"}else{"gh"};
    let paths=std::env::var_os("PATH")?;
    let name=std::env::split_paths(&paths).filter(|p|p.is_absolute()).map(|p|p.join(exe))
        .find(|p|p.is_file()&&files::absolute(&p.to_string_lossy()).is_ok())?;
    let route=format!("repos/{}{path}",s.repo);
    let data=body.map(V::to_string);
    let result=spawn_blocking(move||{
        let mut cmd=Command::new(name);
        #[cfg(windows)]{
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        cmd.args(["api","--hostname","github.com","--include","--method",
            if data.is_some(){"POST"}else{"GET"},&route]);
        if data.is_some(){cmd.args(["--input","-"]);}
        cmd.env("GH_PROMPT_DISABLED","1").env("GH_NO_UPDATE_NOTIFIER","1")
            .env("GH_DEBUG","").env("GH_PAGER","").env("NO_COLOR","1");
        process::execute(cmd,data)
    });
    match tokio::time::timeout(Duration::from_secs(14),result).await{
        Ok(Ok(Err(AUTH))) if body.is_none()=>None,
        Ok(Ok(v))=>Some(v),_=>Some(Err(BAD))
    }
}
fn decode(raw:&[u8])->Fetch<Page>{
    let v=std::str::from_utf8(raw).map_err(|_|BAD)?;
    let (head,body)=v.split_once("\r\n\r\n").or_else(||v.split_once("\n\n")).ok_or(BAD)?;
    if !head.starts_with("HTTP/")||!head.split_whitespace().nth(1).is_some_and(|s|s.starts_with('2')){return Err(AUTH)}
    let next=head.lines().find(|s|s.to_ascii_lowercase().starts_with("link:"))
        .map(|s|s.contains("rel=\"next\"")||s.contains("rel=next"));
    Ok((serde_json::from_str(body).map_err(|_|BAD)?,next))
}
#[test]
fn decodes_headers(){
    let (v,more)=decode(b"HTTP/2 200 OK\r\nLink: <x>; rel=\"next\"\r\n\r\n[7]").unwrap();
    assert_eq!(v[0],7);
    assert_eq!(more,Some(true));
    assert!(decode(b"HTTP/2 401\r\n\r\n{}").is_err());
}
