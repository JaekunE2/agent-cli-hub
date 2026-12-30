use super::*;

#[test]
fn native_runtime_launcher_uses_only_its_own_binary() {
    let root=env::temp_dir().join("한글 설치 경로");
    let command=native_command(&root.join("hub")).unwrap();
    assert_eq!(command.get_program(),root.join("runtime/hub-server.exe"));
    assert_eq!(command.get_args().count(),0);
    assert!(command.get_envs().any(|(k,v)|k=="CCD_NATIVE_RELAY" && v.is_some_and(|s|s=="1")));
}

#[test]
fn token_prefers_file_and_only_accepts_the_selected_loopback_url() {
    let dir = env::temp_dir().join(format!("agent-cli-hub-token-test-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let secret = dir.join(".token");
    let url_file = dir.join("url.txt");
    let base = Url::parse("http://127.0.0.1:7777/").unwrap();
    let fallback_url = "http://127.0.0.1:7777/?t=fixture%26value";
    fs::write(&url_file, fallback_url).unwrap();
    fs::write(&secret, "file-fixture\r\n").unwrap();
    assert_eq!(token(&dir, &base).as_deref(), Some("file-fixture"));
    fs::remove_file(&secret).unwrap();
    assert_eq!(token(&dir, &base).as_deref(), Some("fixture&value"));
    for invalid in [
        "http://127.0.0.1:8888/?t=other-port",
        "http://example.invalid:7777/?t=other-origin",
        "http://127.0.0.1:7777/another-path?t=other-path",
    ] {
        fs::write(&url_file, invalid).unwrap();
        assert!(token(&dir, &base).is_none());
    }
    fs::remove_file(&url_file).unwrap();
    fs::remove_dir(&dir).unwrap();
}

// Reproduce a tray reconnect without touching the user's server or terminal host.
#[cfg(all(test, windows))]
#[test]
fn tray_restart_waits_for_slow_http_and_preserves_pty() {
    use crate::{backend, hub, service::change};
    use std::{env, fs, net::TcpListener, process::Command, time::Duration};
    if env::var_os("HUB_RESTART_TEST_CHILD").is_none() {
        let status = Command::new(env::current_exe().unwrap())
            .arg("tray_restart_waits_for_slow_http_and_preserves_pty")
            .env("HUB_RESTART_TEST_CHILD", "1")
            .env_remove("CCD_PTY_PORT")
            .status()
            .unwrap();
        assert!(status.success());
        return;
    }
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let root = env::temp_dir().join(format!("hub restart {}", std::process::id()));
    fs::create_dir(&root).unwrap();
    env::set_var("CCD_PORT", port.to_string());
    env::set_var("CCD_HUB_DIR", &root);
    fs::write(root.join(".token"), "fixture").unwrap();
    fs::write(
        root.join("ptyhost.js"),
        r#"
const fs=require('fs')
const p=require('net').createServer(s=>s.end())
p.listen(0,'127.0.0.1',()=>fs.writeFileSync('port',String(p.address().port)))
setInterval(()=>{if(fs.existsSync('stop'))process.exit()},100)
setTimeout(()=>process.exit(),90000)
"#,
    )
    .unwrap();
    fs::write(root.join("server.js"),r#"
const fs=require('fs'), port=+process.env.CCD_PORT
let slow=!!process.env.CCD_PTY_PORT
require('http').createServer((q,r)=>{
 const send=(data,code=200)=>{r.writeHead(code);r.end(JSON.stringify(data))}
 if(q.headers['x-token']!=='fixture'){
   if(slow){slow=false;fs.writeFileSync('delayed','1');return setTimeout(()=>send({error:'bad token'},401),4100)}
   return send({error:'bad token'},401)
 }
 if(q.url==='/api/overview')return send({services:{hub:{port},ptyHost:{ok:true}}})
 if(q.url==='/api/desktop/identity')return send({pid:process.pid,ptyPid:+fs.readFileSync('pty'),ptyPort:+fs.readFileSync('port')})
 if(q.url==='/api/desktop/shutdown'&&q.headers['x-ccd-desktop-pid']===String(process.pid)){
   let b='';q.on('data',x=>b+=x);q.on('end',()=>{
     if(JSON.parse(b).stopPty)return send({},409)
     send({ok:true});setTimeout(()=>process.exit(),50)
   });return
 }
 send({},404)
}).listen(port,'127.0.0.1')
setInterval(()=>{if(fs.existsSync('stop'))process.exit()},100)
setTimeout(()=>process.exit(),90000)
"#).unwrap();
    let node = env::split_paths(&env::var_os("PATH").unwrap())
        .filter(|p| p.is_absolute())
        .map(|p| p.join("node.exe"))
        .find(|p| p.is_file()).unwrap();
    let mut pty = Command::new(node)
        .arg(root.join("ptyhost.js"))
        .current_dir(&root)
        .spawn()
        .unwrap();
    fs::write(root.join("pty"), pty.id().to_string()).unwrap();
    for _ in 0..100 {
        if root.join("port").exists() {
            break;
        }
        std::thread::sleep(Duration::from_millis(30));
    }
    drop(listener);
    let mut child = None;
    let result = tauri::async_runtime::block_on(async {
        child.replace(backend::start(&root, port, None)?);
        hub::connect(&mut child, None).await?;
        let mut old = child.take().unwrap();
        let result = change(&mut child, true).await;
        fs::write(root.join("stop"), "").unwrap();
        old.wait().unwrap();
        result?;
        assert_ne!(old.id(), child.as_ref().unwrap().id());
        Ok::<(), String>(())
    });
    fs::write(root.join("stop"), "").unwrap();
    pty.wait().unwrap();
    if let Some(mut server) = child {
        server.wait().unwrap();
    }
    let delayed = root.join("delayed").exists();
    for file in [
        "server-stderr.log",
        "port",
        "pty",
        "stop",
        "delayed",
        ".token",
        "server.js",
        "ptyhost.js",
    ] {
        if root.join(file).is_file() {
            fs::remove_file(root.join(file)).unwrap();
        }
    }
    fs::remove_dir(root).unwrap();
    result.unwrap();
    assert!(delayed);
}
