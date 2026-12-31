use super::*;
use std::{sync::mpsc, time::Duration};

pub(super) fn wait(window: &tauri::WebviewWindow, condition: &str, step: &str) -> Result<(),String> {
    for i in 0..140 {
        let (tx,rx) = mpsc::channel();
        let script = format!("(()=>{{try{{return !!({condition})}}catch{{return false}}}})()");
        if window.eval_with_callback(script, move |value| { let _ = tx.send(value); }).is_ok()
            && rx.recv_timeout(Duration::from_secs(1)).as_deref()==Ok("true") {
            println!("Passed: {step}");
            return Ok(());
        }
        if i==16 || i==100 {
            let _ = window.eval_with_callback(r#"[
              location.protocol,location.hostname,document.readyState,typeof window.__TAURI_INTERNALS__,
              document.querySelector('#choices')?.hidden,
              document.querySelector('#status')?.textContent==='unknown path'
            ]"#, |v| eprintln!("Window test: status {v}"));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Err(format!("Timed out: {step}"))
}

pub fn exercise(app: &tauri::AppHandle, root: PathBuf) -> Result<(),String> {
    let window = app.get_webview_window("main").ok_or("main webview missing")?;
    let click = |id:&str| window.eval(format!("document.getElementById('{id}').click()"))
        .map_err(|e|e.to_string());
    if root.join("fixture").is_dir() {
        wait(&window,"!document.querySelector('#choices').hidden && document.querySelector('#status').textContent.includes('처음')","first run")?;
        click("import")?;
        wait(&window,"document.getElementById('status').textContent.includes('취소')","cancelled folder")?;
        click("extended")?;
        *app.state::<Picker>().0.lock().unwrap() = Some(root.join("fixture"));
        click("import")?;
        wait(&window,"document.getElementById('import').hidden && !document.getElementById('choices').hidden","completed import")?;
        std::fs::rename(root.join("fixture"), root.join("disconnected")).map_err(|e| e.to_string())?;
        click("local")?;
    } else {
        println!("Passed: source unavailable on restart");
    }
    wait(&window,"location.hostname==='127.0.0.1' && typeof viewProjects==='function'","dashboard navigation")?;
    wait(&window,"document.documentElement.dataset.theme==='neural' && document.documentElement.dataset.neuralMode==='particle'","imported neural theme")?;
    wait(&window,"document.documentElement.dataset.font==='mono' && localStorage.getItem('ach-side-width')==='332' && JSON.parse(localStorage.getItem('ach.dockOrder.v1'))[0]==='chat'","imported desktop layout")?;
    window.eval("void viewProjects()").map_err(|e|e.to_string())?;
    wait(&window,"document.body.innerText.includes('NativeFixture')","imported project")
}
