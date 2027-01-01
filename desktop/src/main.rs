#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

mod backend;
mod bridge;
#[cfg(windows)]
mod elevation;
mod hub;
mod integrity;
mod local_update;
mod mini;
mod linked;
mod notifications;
mod overview;
mod service;
mod tray;
#[cfg(all(windows, test))]
mod window_smoke;

type Server = tauri::async_runtime::Mutex<Option<std::process::Child>>;

#[cfg(windows)]
pub(crate) fn set_webview_memory_low(wv: &tauri::WebviewWindow, low: bool) {
    let _ = wv.with_webview(move |platform| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows::core::Interface;
        if let Ok(core) = platform.controller().CoreWebView2() {
            if let Ok(wv19) = core.cast::<ICoreWebView2_19>() {
                let level = if low {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = wv19.SetMemoryUsageTargetLevel(level);
            }
        }
    });
}

#[tauri::command]
async fn connect_hub(
    window: tauri::WebviewWindow,
    server: tauri::State<'_, Server>,
    mode: Option<String>,
) -> Result<(), String> {
    static FIRST: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(true);
    if FIRST.swap(false, std::sync::atomic::Ordering::Relaxed)
        && mode.as_deref() == Some("auto")
        && std::env::args().any(|arg| arg == "--setup")
    {
        return Err(if hub::side() {
            "병행 실행 모드입니다. 이 설치본은 로컬 포트 17777을 사용합니다. 기존 허브의 터미널과 모바일 연결은 유지됩니다."
        } else {
            "설치가 끝났습니다. 기존 데이터를 한 번 가져오거나 사용할 허브를 선택하세요."
        }.into());
    }
    if matches!(mode.as_deref(), Some("import" | "import-local")) {
        let guard = server.try_lock().map_err(|_| "연결 중입니다.")?;
        if guard.is_some() || linked::active().is_some() {
            return Err("새 설치본에서만 가져올 수 있습니다.".into());
        }
        linked::transfer::run(window.clone(), mode.as_deref()==Some("import-local")).await?;
        linked::resolve(&window, "local").await?;
        return Ok(());
    }
    let app = window.app_handle().clone();
    tray::set_status(&app, tray::ServerStatus::Starting { port: hub::port().unwrap_or(7777) });
    let res = {
        let mut server = server
            .try_lock()
            .map_err(|_| "A connection attempt is already running.")?;
        match linked::resolve(&window, mode.as_deref().unwrap_or("auto")).await {
            Ok(Some(url)) => Ok(url),
            Ok(None) => hub::connect(&mut server, None).await,
            Err(e) => Err(e),
        }
    };
    tray::refresh_status_async(app);
    let url = res?;
    window
        .navigate(url)
        .map_err(|_| "Could not open the hub dashboard.".into())
}

fn main() {
    let result = integrity::verify();
    local_update::command(result.is_ok() && integrity::packaged());
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--verify-package")) {
        std::process::exit(if integrity::packaged() && result.is_ok() { 0 } else { 2 });
    }
    if let Err(error) = result {
        #[cfg(windows)]
        elevation::show_startup_error(&error);
        #[cfg(not(windows))]
        eprintln!("{error}");
        return;
    }
    #[cfg(windows)]
    if let Err(error) = elevation::wait_for_launcher() {
        elevation::show_startup_error(&error);
        return;
    }
    let mut context = tauri::generate_context!();
    if hub::side() {
        context.config_mut().identifier.push_str(".side");
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if local_update::handoff(app, &args) { return; }
            notifications::activate(app, &args);
            tray::restore(app);
        }))
        .manage(Server::default())
        .manage(notifications::Pending::default())
        .setup(|app| {
            notifications::activate(app.handle(), &std::env::args().collect::<Vec<_>>());
            if let Ok(port) = hub::port() {
                bridge::grant(app, port)?;
            }
            tray::install(app.handle())?;
            Ok(())
        })
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                notifications::deliver(webview, payload.url());
            }
        })
        .on_webview_event(bridge::on_drag_drop)
        .on_window_event(|window, event| {
            bridge::on_window_drag_drop(window, event);
            if window.label() == "main" {
                match event {
                    tauri::WindowEvent::Focused(true) => {
                        notifications::clear_attention(window);
                        #[cfg(windows)]
                        if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                            set_webview_memory_low(&wv, false);
                        }
                    }
                    #[cfg(windows)]
                    tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Focused(false)
                        if window.is_minimized().unwrap_or(false) =>
                    {
                        if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                            set_webview_memory_low(&wv, true);
                        }
                    }
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        #[cfg(windows)]
                        if let Some(wv) = window.app_handle().get_webview_window(window.label()) {
                            set_webview_memory_low(&wv, true);
                        }
                        if let Err(error) = window.hide() {
                            eprintln!("Could not hide the hub window: {error}");
                        }
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            connect_hub,
            linked::supplement::supplement_hub,
            bridge::pick_folder,
            bridge::window_action,
            notifications::notify_terminal,
            notifications::notify_attention
        ])
        .run(context)
        .expect("Could not run Agent CLI Hub");
}
