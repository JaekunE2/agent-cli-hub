use super::*;
mod git;

#[test]
#[ignore = "uses a disposable loopback Hub and WebView2 profile"]
fn native_board() {
    let port=hub::port().unwrap();
    assert!(port>10000);
    let root=env::current_dir().unwrap();
    assert!(root.file_name().unwrap().to_str().unwrap().starts_with("native-ui-"));
    assert_eq!(PathBuf::from(env::var_os("WEBVIEW2_USER_DATA_FOLDER").unwrap()),root.join("webview"));
    let mut page=hub::base_url().unwrap();
    let key=std::fs::read_to_string(root.join(".token")).unwrap();
    page.query_pairs_mut().append_pair("t",&key);
    let mut context=tauri::generate_context!();
    let conf=context.config_mut();
    conf.identifier=format!("test.agenthub.board.p{port}");
    let main=&mut conf.app.windows[0];
    main.visible=false;
    main.focus=false;
    main.additional_browser_args=Some("--disable-gpu --disable-background-networking".into());
    let app=tauri::Builder::default().any_thread()
        .invoke_handler(tauri::generate_handler![bridge::window_action])
        .setup(move |app| {
            bridge::grant(app,port)?;
            let window=app.get_webview_window("main").unwrap();
            window.navigate(page)?;
            let handle=app.handle().clone();
            std::thread::spawn(move || {
                let run=|| -> Result<(),String> {
                    driver::wait(&window,"location.hostname==='127.0.0.1' && typeof openProject==='function' && document.querySelector('#view')?.childElementCount","desktop dashboard")?;
                    window.eval("void openProject('', 'board')").map_err(|e|e.to_string())?;
                    driver::wait(&window,"document.querySelector('#view [data-edit=first]')?.textContent.includes('작업 화면 전환')","desktop project")?;
                    window.eval("document.querySelector('#view [data-edit=first]').click()").map_err(|e|e.to_string())?;
                    driver::wait(&window,"document.querySelector('[data-drw-stage=planned]')","desktop task")?;
                    window.eval("location.assign('/?open=session:00000000-1111-2222-3333-000000000001&tab=chat')").map_err(|e|e.to_string())?;
                    let visible=r#"document.querySelector('.smart-meter[aria-valuenow="62"]')?.getClientRects().length &&
                        /(?:2회차|Run 2).*62%/.test(document.querySelector('.smart-value')?.textContent)"#;
                    driver::wait(&window,visible,"desktop Goal")?;
                    window.eval("window.__beforeReload=true;location.reload()").map_err(|e|e.to_string())?;
                    driver::wait(&window,&format!("!window.__beforeReload && {visible}"),"desktop Goal reload")?;
                    git::check(&window)
                };
                let result=run();
                if let Err(e)=&result {eprintln!("Window test: {e}");}
                handle.exit(if result.is_ok(){0}else{1});
            });
            Ok(())
        }).build(context).unwrap();
    assert_eq!(app.run_return(|_, _| {}),0);
}
