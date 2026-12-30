use super::*;
use std::{io::{Read,Write},net::TcpListener,time::Duration};

#[test]
fn link_existing_without_starting_or_copying() {
    let root=std::env::temp_dir().join(format!("hub-link-{}-호환",std::process::id()));
    let dir=root.join("hub");
    fs::create_dir_all(&dir).unwrap();
    assert!(folder(&root).is_err());
    for name in ["server.js","ptyhost.js"] {fs::write(dir.join(name),"").unwrap();}
    assert_eq!(folder(&root).unwrap(),dir);
    assert_eq!(folder(&dir).unwrap(),dir);
    fs::write(dir.join(".token"),"local-fixture").unwrap();
    let rt=tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
    for valid in [false,true] {
        let listener=TcpListener::bind("127.0.0.1:0").unwrap();
        let port=listener.local_addr().unwrap().port();
        let page=Url::parse(&format!("http://127.0.0.1:{port}/")).unwrap();
        let worker=std::thread::spawn(move ||{
            for authenticated in [false,true] {
                let (mut socket,_)=listener.accept().unwrap();
                socket.set_read_timeout(Some(Duration::from_secs(4))).unwrap();
                let mut buf=[0;2048];
                let n=socket.read(&mut buf).unwrap();
                assert_eq!(String::from_utf8_lossy(&buf[..n]).to_lowercase().contains("x-token: local-fixture"),authenticated);
                let (status,body)=if authenticated && valid {
                    ("200 OK",serde_json::json!({"services":{"hub":{"port":port},"ptyHost":{"ok":true}}}))
                }else{("401 Unauthorized",serde_json::json!({"error":"bad token"}))};
                write!(socket,"HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",body.to_string().len()).unwrap();
            }
        });
        assert_eq!(rt.block_on(attach(&dir,page)).is_ok(),valid);
        worker.join().unwrap();
    }
    assert_eq!(fs::read_dir(&dir).unwrap().count(),3);
    for name in ["server.js","ptyhost.js",".token"]{fs::remove_file(dir.join(name)).unwrap();}
    let runtime=root.join("runtime");
    fs::create_dir(&runtime).unwrap();
    fs::write(runtime.join("hub-server.exe"),"").unwrap();
    assert!(folder(&root).is_err());
    fs::write(runtime.join("ptyhost.exe"),"").unwrap();
    assert_eq!(folder(&root).unwrap(),dir);
    assert_eq!(folder(&dir).unwrap(),dir);
    for name in ["hub-server.exe","ptyhost.exe"]{fs::remove_file(runtime.join(name)).unwrap();}
    fs::remove_dir(runtime).unwrap();
    fs::remove_dir(dir).unwrap();
    fs::remove_dir(root).unwrap();
}
