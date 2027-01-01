use super::*;
use std::{env, path::PathBuf, sync::Mutex};

mod driver;
mod mini;
mod dashboard;
pub struct Picker(pub Mutex<Option<PathBuf>>);

#[test]
#[ignore = "requires a disposable installation and the matching release manifest"]
fn native_import() {
    assert!(integrity::packaged());
    integrity::verify().unwrap();
    let root = env::current_exe().unwrap().parent().unwrap().to_owned();
    assert_eq!(root.file_name().unwrap(), "native-check");
    let resume = root.join("disconnected/hub/data/projects.json").is_file();
    assert_eq!(root.join("hub/.token").exists(), resume);
    assert_eq!(root.join("fixture").exists(), !resume);
    let port = hub::port().unwrap();
    assert!(port > 10000);
    let mut context = tauri::generate_context!();
    let conf = context.config_mut();
    conf.identifier = format!("test.agenthub.p{port}");
    let main = &mut conf.app.windows[0];
    main.visible = false;
    main.focus = false;
    main.additional_browser_args = Some("--disable-gpu --disable-background-networking".into());
    let app = tauri::Builder::default()
        .any_thread()
        .manage(Server::default())
        .manage(Picker(Mutex::new(None)))
        .manage(notifications::Pending::default())
        .invoke_handler(tauri::generate_handler![
            connect_hub, bridge::pick_folder, bridge::window_action,
            notifications::notify_terminal, notifications::notify_attention
        ])
        .setup(move |app| {
            bridge::grant(app, port)?;
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let ok = driver::exercise(&handle, root);
                if let Err(ref reason) = ok { eprintln!("Window test: {reason}"); }
                let stopped = tauri::async_runtime::block_on(async {
                    let server = handle.state::<Server>();
                    let mut guard = server.lock().await;
                    if guard.is_some() { service::change(&mut guard, false).await?; }
                    Ok::<_, String>(())
                });
                if let Err(ref reason) = stopped { eprintln!("Test shutdown: {reason}"); }
                handle.exit(if ok.is_ok() && stopped.is_ok() { 0 } else { 1 });
            });
            Ok(())
        })
        .build(context).unwrap();
    assert_eq!(app.run_return(|_, _| {}), 0);
}
