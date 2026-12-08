#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

mod backend;
mod bridge;
#[cfg(windows)]
mod elevation;
mod hub;
mod notifications;
mod overview;
mod service;
mod tray;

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
) -> Result<(), String> {
    let app = window.app_handle().clone();
    tray::set_status(&app, tray::ServerStatus::Starting { port: hub::port().unwrap_or(7777) });
    let res = {
        let mut server = server
            .try_lock()
            .map_err(|_| "A connection attempt is already running.")?;
        hub::connect(&mut server, None).await
    };
    tray::refresh_status_async(app);
    let url = res?;
    window
        .navigate(url)
        .map_err(|_| "Could not open the hub dashboard.".into())
}

fn main() {
    #[cfg(windows)]
    if let Err(error) = elevation::wait_for_launcher() {
        elevation::show_startup_error(&error);
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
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
            bridge::pick_folder,
            bridge::window_action,
            notifications::notify_terminal,
            notifications::notify_attention
        ])
        .run(tauri::generate_context!())
        .expect("Could not run Agent CLI Hub");
}
