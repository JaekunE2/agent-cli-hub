use super::*;
use std::io::{BufRead,BufReader};
use std::process::{Command,Stdio};

// Synthetic worker runs only the reviewed request handler with a temporary key.
// It does not launch the bundled app, a provider, a watcher or a browser.
#[tokio::test]
async fn native_client_matches_the_local_app_and_does_not_fallback(){
    let root=tempfile::tempdir().unwrap();
    let key=crate::auth::random().unwrap();
    std::fs::write(root.path().join(".token"),&key).unwrap();
    let mut cmd=Command::new("node");
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut worker=cmd.current_dir(env!("CARGO_MANIFEST_DIR")).env("HUB_DIR",root.path())
        .env("CCD_PORT","43113").env_remove("NODE_OPTIONS")
        .args(["--input-type=module","-e",include_str!("peer.mjs")])
        .stdout(Stdio::piped()).stdin(Stdio::null()).spawn().unwrap();
    let mut line=String::new();
    BufReader::new(worker.stdout.take().unwrap()).read_line(&mut line).unwrap();
    let port=line.trim().parse::<u16>().unwrap();
    let body=input(&json!({"action":"integrated","value":{"question":"검증\n\"팀\""}})).unwrap();
    let mismatch=transport::send(port,43114,&key,body.clone()).await;
    let response=transport::send(port,43113,&key,body).await;
    let exit=worker.wait().unwrap();
    assert_eq!(mismatch.unwrap_err(),REFUSED);
    let (code,Json(result))=response.unwrap();
    assert_eq!(code,Code::OK);
    assert_eq!(result,json!({"ok":true,"calls":1}));
    assert!(exit.success());
}
