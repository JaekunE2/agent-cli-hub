use super::*;
use std::{process::{Command,Stdio},io::{BufReader,BufRead,Write}};
use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD};
#[test]
fn legacy_subscriber_receives_verified_native_notification(){
    let mut receiver=Command::new("node").current_dir(env!("CARGO_MANIFEST_DIR"))
        .arg("../native-push-receiver.cjs").stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
    let mut input=String::new();
    BufReader::new(receiver.stdout.take().unwrap()).read_line(&mut input).unwrap();
    let device:V=serde_json::from_str(&input).unwrap();
    let signer=wire::Identity::open(Some(&device["key"])).unwrap();
    let header=signer.authorization("https://fcm.googleapis.com");
    let payload=wire::encrypt(&device,&json!({"status":"done","title":"테스트 작업","target":"term:2"})).unwrap();
    let data=json!({"header":header,"payload":URL_SAFE_NO_PAD.encode(payload)});
    receiver.stdin.take().unwrap().write_all(data.to_string().as_bytes()).unwrap();
    assert!(receiver.wait().unwrap().success());
}
