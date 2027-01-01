use crate::{backend, hub, service, Server};
use reqwest::StatusCode;
use serde_json::Value;
use std::{sync::Mutex, time::Duration};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WebviewWindow, Wry,
};

pub(crate) mod dialog;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ServerStatus {
    Online { port: u16, terms: usize, busy: usize },
    Starting { port: u16 },
    Offline { port: u16 },
}

impl ServerStatus {
    pub fn dot_color(&self) -> [u8; 4] {
        match self {
            Self::Online { .. } => [34, 197, 94, 255],
            Self::Starting { .. } => [245, 158, 11, 255],
            Self::Offline { .. } => [239, 68, 68, 255],
        }
    }

    pub fn menu_label(&self) -> String {
        match self {
            Self::Online { port, terms, busy } if *busy > 0 => {
                format!("● 서버 실행 중 (:{port} · 실행 {busy} / 터미널 {terms})")
            }
            Self::Online { port, terms, .. } => {
                format!("● 서버 실행 중 (:{port} · 터미널 {terms})")
            }
            Self::Starting { port } => format!("◐ 서버 연결 중… (:{port})"),
            Self::Offline { port } => format!("○ 서버 오프라인 (:{port})"),
        }
    }

    pub fn tooltip_label(&self, attention: Option<&str>) -> String {
        let base = match self {
            Self::Online { port, terms, busy } if *busy > 0 => {
                format!("서버 실행 중 (:{port} · 실행 {busy} / 터미널 {terms})")
            }
            Self::Online { port, terms, .. } => {
                format!("서버 실행 중 (:{port} · 터미널 {terms})")
            }
            Self::Starting { port } => format!("서버 연결 중 (:{port})"),
            Self::Offline { port } => format!("서버 오프라인 (:{port})"),
        };
        match attention.map(str::trim).filter(|s| !s.is_empty()) {
            Some(summary) => format!("Agent CLI Hub — {base} · {summary}"),
            None => format!("Agent CLI Hub — {base}"),
        }
    }
}

pub fn icon_with_status_dot(base: &Image<'_>, color: [u8; 4]) -> Image<'static> {
    let w = base.width();
    let h = base.height();
    let mut rgba = base.rgba().to_vec();
    if w == 0 || h == 0 {
        return Image::new_owned(rgba, w, h);
    }
    let min_dim = w.min(h) as f32;
    let cx = w as f32 * 0.74;
    let cy = h as f32 * 0.74;
    let r_out = (min_dim * 0.24).max(3.2);
    let r_in = (min_dim * 0.17).max(2.2);
    for y in 0..h {
        for x in 0..w {
            let dx = x as f32 - cx;
            let dy = y as f32 - cy;
            let dist = (dx * dx + dy * dy).sqrt();
            let px = if dist <= r_in {
                Some(color)
            } else if dist <= r_out {
                Some([255, 255, 255, 240])
            } else {
                None
            };
            if let Some(c) = px {
                let idx = ((y * w + x) as usize) * 4;
                if idx + 3 < rgba.len() {
                    rgba[idx..idx + 4].copy_from_slice(&c);
                }
            }
        }
    }
    Image::new_owned(rgba, w, h)
}

pub fn parse_overview_status(body: &Value, port: u16) -> ServerStatus {
    if body["services"]["hub"]["port"].as_u64() != Some(u64::from(port)) {
        return ServerStatus::Offline { port };
    }
    if body["services"]["ptyHost"]["ok"].as_bool() != Some(true) {
        return ServerStatus::Starting { port };
    }
    let mut terms = 0usize;
    let mut busy = 0usize;
    if let Some(arr) = body["terms"].as_array() {
        for t in arr {
            if t["exited"].is_null() {
                terms += 1;
                if t["status"].as_str() == Some("busy") {
                    busy += 1;
                }
            }
        }
    }
    ServerStatus::Online { port, terms, busy }
}

struct TrayStatusInner {
    status: ServerStatus,
    attention: Option<String>,
    status_item: MenuItem<Wry>,
}

struct TrayStatus(Mutex<TrayStatusInner>);

fn apply_tray_visuals(app: &AppHandle, status: &ServerStatus, attention: Option<&str>, update_icon: bool) {
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(&status.tooltip_label(attention)));
        if update_icon {
            if let Some(base_icon) = app.default_window_icon() {
                let _ = tray.set_icon(Some(icon_with_status_dot(base_icon, status.dot_color())));
            }
        }
    }
}

pub fn set_status(app: &AppHandle, next: ServerStatus) -> Option<ServerStatus> {
    let Some(state) = app.try_state::<TrayStatus>() else {
        return None;
    };
    let (prev, attention, item) = {
        let mut guard = state.0.lock().expect("tray status lock");
        if guard.status == next {
            return None;
        }
        let prev = std::mem::replace(&mut guard.status, next.clone());
        (prev, guard.attention.clone(), guard.status_item.clone())
    };
    let _ = item.set_text(next.menu_label());
    apply_tray_visuals(app, &next, attention.as_deref(), true);
    Some(prev)
}

pub fn set_attention(app: &AppHandle, summary: Option<String>) {
    let Some(state) = app.try_state::<TrayStatus>() else {
        if let Some(tray) = app.tray_by_id("main") {
            let text = match summary.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                Some(s) => format!("Agent CLI Hub — {s}"),
                None => "Agent CLI Hub".into(),
            };
            let _ = tray.set_tooltip(Some(&text));
        }
        return;
    };
    let (status, attention) = {
        let mut guard = state.0.lock().expect("tray status lock");
        guard.attention = summary.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
        (guard.status.clone(), guard.attention.clone())
    };
    apply_tray_visuals(app, &status, attention.as_deref(), false);
}

pub async fn probe_server_status() -> ServerStatus {
    probe_server_status_with_reason().await.0
}

async fn probe_server_status_with_reason() -> (ServerStatus, Option<String>) {
    let port = hub::port().unwrap_or(7777);
    let Ok(base) = hub::base_url() else {
        return (ServerStatus::Offline { port }, Some("invalid_base_url".into()));
    };
    let Ok(client) = hub::client() else {
        return (ServerStatus::Offline { port }, Some("http_client_init_failed".into()));
    };
    let endpoint = match base.join("api/overview") {
        Ok(u) => u,
        Err(_) => return (ServerStatus::Offline { port }, Some("invalid_overview_url".into())),
    };
    let mut req = client.get(endpoint);
    if let Some(dir) = crate::linked::active().or_else(|| backend::directory().ok()) {
        if let Some(tok) = backend::token(&dir, &base) {
            req = req.header("x-token", tok);
        }
    }
    match req.send().await {
        Ok(resp) if resp.status() == StatusCode::OK => match resp.json::<Value>().await {
            Ok(body) => {
                let st = parse_overview_status(&body, port);
                if matches!(st, ServerStatus::Online { .. }) { service::recovery::observed(&body); }
                let reason = matches!(st, ServerStatus::Offline { .. }).then(|| "overview_port_mismatch".to_owned());
                (st, reason)
            }
            Err(err) => (ServerStatus::Starting { port }, Some(format!("overview_json_err: {err}"))),
        },
        Ok(resp) if resp.status() == StatusCode::UNAUTHORIZED => (ServerStatus::Starting { port }, None),
        Ok(resp) => (ServerStatus::Offline { port }, Some(format!("http_{}", resp.status().as_u16()))),
        Err(err) => (ServerStatus::Offline { port }, Some(format!("request_err: {err}"))),
    }
}

fn log_offline_transition(app: &AppHandle, prev: &ServerStatus, next: &ServerStatus, reason: Option<&str>) {
    if !matches!(next, ServerStatus::Offline { .. }) || matches!(prev, ServerStatus::Offline { .. }) {
        return;
    }
    let Ok(dir) = backend::directory() else {
        return;
    };
    let ts_secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let child_info = match app.try_state::<crate::Server>() {
        Some(server_state) => match server_state.try_lock() {
            Ok(mut guard) => match guard.as_mut() {
                Some(child) => {
                    let pid = child.id();
                    match child.try_wait() {
                        Ok(Some(status)) => format!("child_pid={pid} exited={status} code={:?}", status.code()),
                        Ok(None) => format!("child_pid={pid} still_running"),
                        Err(e) => format!("child_pid={pid} try_wait_err={e}"),
                    }
                }
                None => "no_managed_child".into(),
            },
            Err(_) => "server_lock_busy".into(),
        },
        None => "no_server_state".into(),
    };
    let line = format!(
        "[unix={ts_secs}] [offline-transition] prev={prev:?} reason={} {child_info}\n",
        reason.unwrap_or("unknown")
    );
    let path = dir.join("desktop-monitor.log");
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        use std::io::Write;
        let _ = f.write_all(line.as_bytes());
    }
}

pub fn refresh_status_async(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let (probed, reason) = probe_server_status_with_reason().await;
        if let Some(prev) = set_status(&app, probed.clone()) {
            log_offline_transition(&app, &prev, &probed, reason.as_deref());
        }
    });
}

fn spawn_status_monitor(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            let (probed, reason) = probe_server_status_with_reason().await;
            if let Some(prev) = set_status(&app, probed.clone()) {
                log_offline_transition(&app, &prev, &probed, reason.as_deref());
            }
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
    });
}

pub fn restore(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        for result in [window.show(), window.unminimize(), window.set_focus()] {
            if let Err(error) = result {
                eprintln!("Could not restore Agent CLI Hub: {error}");
            }
        }
    }
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    let port = hub::port().unwrap_or(7777);
    let initial = ServerStatus::Starting { port };
    let status_item = MenuItem::with_id(app, "status", initial.menu_label(), false, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let open = MenuItem::with_id(app, "open", "허브 열기", true, None::<&str>)?;
    let mini = MenuItem::with_id(app, "mini", "미니 허브 · 메모", true, None::<&str>)?;
    let terminal = MenuItem::with_id(app, "terminal", "새 터미널", true, None::<&str>)?;
    let restart = MenuItem::with_id(app, "restart", "허브 서버 재시작", true, None::<&str>)?;
    let exit = MenuItem::with_id(app, "exit", "런처만 종료 (세션 유지)", true, None::<&str>)?;
    let stop = MenuItem::with_id(app, "stop", "전체 종료…", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&status_item, &sep, &open, &mini, &terminal, &restart])?;
    #[cfg(windows)]
    menu.append(&MenuItem::with_id(
        app, "elevate", "관리자 권한으로 다시 열기", !crate::elevation::is_admin(), None::<&str>,
    )?)?;
    menu.append_items(&[&exit, &stop])?;
    let mut tray = TrayIconBuilder::with_id("main")
        .menu(&menu)
        .tooltip(initial.tooltip_label(None))
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                restore(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => restore(app),
            "mini" => {
                let app=app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error)=crate::mini::open(&app,"home"){
                        restore(&app);
                        if let Some(w)=app.get_webview_window("main"){
                            dialog::error(&w,&format!("미니 허브 창을 열 수 없습니다. {error}"));
                        }
                    }
                });
            },
            "terminal" => new_terminal(app),
            "restart" => change(app, true),
            #[cfg(windows)]
            "elevate" => elevate(app),
            "exit" => {
                if app.state::<Server>().try_lock().is_ok() {
                    app.exit(0);
                }
            }
            "stop" => {
                restore(app);
                if let Some(window) = app.get_webview_window("main") {
                    if dialog::confirm(&window) {
                        change(app, false);
                    }
                }
            }
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon_with_status_dot(icon, initial.dot_color()));
    }
    tray.build(app)?;
    app.manage(TrayStatus(Mutex::new(TrayStatusInner {
        status: initial,
        attention: None,
        status_item,
    })));
    spawn_status_monitor(app.clone());
    service::recovery::start(app.clone());
    Ok(())
}

#[cfg(windows)]
fn elevate(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let state = app.state::<Server>();
    let Ok(_server) = state.try_lock() else {
        dialog::error(&window, "허브 연결 작업이 끝난 뒤 다시 시도하세요.");
        return;
    };
    match crate::elevation::relaunch(&window) {
        Ok(true) => app.exit(0),
        Ok(false) => {}
        Err(error) => dialog::error(&window, &error),
    }
}

fn is_dashboard(window: &WebviewWindow) -> bool {
    window
        .url()
        .ok()
        .zip(hub::base_url().ok())
        .is_some_and(|(page, base)| page.origin() == base.origin() && page.path() == "/")
}

fn new_terminal(app: &AppHandle) {
    restore(app);
    if let Some(window) = app.get_webview_window("main") {
        if !is_dashboard(&window) {
            dialog::error(
                &window,
                "허브 연결이 완료된 뒤 새 터미널을 다시 선택하세요.",
            );
        } else if let Err(error) = window.eval("document.getElementById('btnSideNew')?.click()") {
            dialog::error(
                &window,
                &format!("새 터미널 화면을 열 수 없습니다. {error}"),
            );
        }
    }
}

fn change(app: &AppHandle, restart: bool) {
    let app = app.clone();
    let port = hub::port().unwrap_or(7777);
    set_status(&app, ServerStatus::Starting { port });
    tauri::async_runtime::spawn(async move {
        let state = app.state::<Server>();
        let result = match state.try_lock() {
            Ok(mut server) => service::change(&mut server, restart).await,
            Err(_) => Err("이미 허브 연결 또는 종료 작업이 진행 중입니다.".into()),
        };
        if matches!(result, Ok(None)) {
            app.exit(0);
            return;
        }
        set_status(&app, probe_server_status().await);
        let ui = app.clone();
        if let Err(error) = app.run_on_main_thread(move || {
            if let Some(window) = ui.get_webview_window("main") {
                match result {
                    Ok(Some(page)) => {
                        let result = if is_dashboard(&window) {
                            window.reload()
                        } else {
                            window.navigate(page)
                        };
                        if let Err(error) = result {
                            dialog::error(&window, &format!("허브 화면을 열 수 없습니다. {error}"));
                        }
                    }
                    Err(error) => {
                        restore(&ui);
                        dialog::error(&window, &error);
                    }
                    _ => {}
                }
            }
        }) {
            eprintln!("Could not report the Hub action: {error}");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn icon_dot_paints_bottom_right_and_keeps_top_left() {
        let size = 32u32;
        let base_rgba = vec![10, 20, 30, 255].repeat((size * size) as usize);
        let base = Image::new_owned(base_rgba, size, size);
        let color = [34, 197, 94, 255];
        let stamped = icon_with_status_dot(&base, color);
        let rgba = stamped.rgba();
        assert_eq!(&rgba[0..4], &[10, 20, 30, 255]);
        let cx = (size as f32 * 0.74).round() as u32;
        let cy = (size as f32 * 0.74).round() as u32;
        let center_idx = ((cy * size + cx) as usize) * 4;
        assert_eq!(&rgba[center_idx..center_idx + 4], &color);
        let ring_x = cx - 6;
        let ring_idx = ((cy * size + ring_x) as usize) * 4;
        assert_eq!(&rgba[ring_idx..ring_idx + 4], &[255, 255, 255, 240]);
    }

    #[test]
    fn server_status_formats_menu_and_tooltip_labels() {
        let on_busy = ServerStatus::Online { port: 7777, terms: 7, busy: 2 };
        assert_eq!(on_busy.menu_label(), "● 서버 실행 중 (:7777 · 실행 2 / 터미널 7)");
        assert_eq!(
            on_busy.tooltip_label(None),
            "Agent CLI Hub — 서버 실행 중 (:7777 · 실행 2 / 터미널 7)"
        );
        assert_eq!(
            on_busy.tooltip_label(Some("응답 완료")),
            "Agent CLI Hub — 서버 실행 중 (:7777 · 실행 2 / 터미널 7) · 응답 완료"
        );

        let on_idle = ServerStatus::Online { port: 7777, terms: 4, busy: 0 };
        assert_eq!(on_idle.menu_label(), "● 서버 실행 중 (:7777 · 터미널 4)");

        let starting = ServerStatus::Starting { port: 7777 };
        assert_eq!(starting.menu_label(), "◐ 서버 연결 중… (:7777)");
        assert_eq!(starting.tooltip_label(None), "Agent CLI Hub — 서버 연결 중 (:7777)");

        let offline = ServerStatus::Offline { port: 7777 };
        assert_eq!(offline.menu_label(), "○ 서버 오프라인 (:7777)");
        assert_eq!(offline.tooltip_label(None), "Agent CLI Hub — 서버 오프라인 (:7777)");
    }

    #[test]
    fn parses_overview_status_variants() {
        let online = json!({
            "services": { "hub": { "port": 7777 }, "ptyHost": { "ok": true } },
            "terms": [
                { "id": 1, "exited": null, "status": "busy" },
                { "id": 2, "exited": null, "status": "idle" },
                { "id": 3, "exited": 0, "status": "busy" }
            ]
        });
        assert_eq!(
            parse_overview_status(&online, 7777),
            ServerStatus::Online { port: 7777, terms: 2, busy: 1 }
        );

        let starting = json!({
            "services": { "hub": { "port": 7777 }, "ptyHost": { "ok": false } },
            "terms": []
        });
        assert_eq!(
            parse_overview_status(&starting, 7777),
            ServerStatus::Starting { port: 7777 }
        );

        assert_eq!(
            parse_overview_status(&online, 7788),
            ServerStatus::Offline { port: 7788 }
        );
    }
}
