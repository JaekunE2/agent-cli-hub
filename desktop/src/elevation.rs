use std::{env, ffi::OsStr, mem::size_of, os::windows::ffi::OsStrExt, process};
use tauri::WebviewWindow;
use windows::{
    core::{w, PCWSTR},
    Win32::{
        Foundation::{CloseHandle, ERROR_CANCELLED, ERROR_INVALID_PARAMETER, WAIT_OBJECT_0},
        System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE},
        UI::{
            Shell::{IsUserAnAdmin, ShellExecuteExW, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW},
            WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, SW_SHOWNORMAL},
        },
    },
};

const HANDOFF: &str = "--elevated-from";

fn wide(value: &OsStr) -> Vec<u16> {
    value.encode_wide().chain([0]).collect()
}

pub fn is_admin() -> bool {
    unsafe { IsUserAnAdmin().as_bool() }
}

pub fn relaunch(window: &WebviewWindow) -> Result<bool, String> {
    if is_admin() {
        return Ok(false);
    }
    let exe = wide(env::current_exe().map_err(|e| e.to_string())?.as_os_str());
    let dir = crate::backend::directory()?;
    let port = crate::hub::port()?;
    let cwd = wide(dir.as_os_str());
    let handle = window.hwnd().map_err(|e| e.to_string())?;
    // A final dot also avoids a trailing backslash escaping the closing quote.
    let mut args = format!("{HANDOFF} {} {port} \"", process::id()).encode_utf16().collect::<Vec<_>>();
    args.extend(dir.join(".").as_os_str().encode_wide());
    args.push('"' as u16);
    if crate::hub::side() { args.extend(" --side".encode_utf16()); }
    args.push(0);
    let mut launch = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC,
        hwnd: handle,
        lpVerb: w!("runas"),
        lpFile: PCWSTR(exe.as_ptr()),
        lpParameters: PCWSTR(args.as_ptr()),
        lpDirectory: PCWSTR(cwd.as_ptr()),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    match unsafe { ShellExecuteExW(&mut launch) } {
        Ok(()) => Ok(true),
        Err(error) if error.code() == ERROR_CANCELLED.to_hresult() => Ok(false),
        Err(error) => Err(format!("Hub를 관리자 권한으로 열지 못했습니다. {error}")),
    }
}

pub fn wait_for_launcher() -> Result<(), String> {
    let mut args = env::args_os().skip(1);
    if args.next().as_deref() != Some(OsStr::new(HANDOFF)) {
        return Ok(());
    }
    let pid: u32 = args.next().and_then(|arg| arg.to_str()?.parse().ok())
        .filter(|pid| *pid > 0 && *pid != process::id()).ok_or("잘못된 Hub 런처 정보입니다.")?;
    let port: u16 = args.next().and_then(|arg| arg.to_str()?.parse().ok())
        .filter(|port| *port > 0).ok_or("잘못된 Hub 포트입니다.")?;
    let dir = args.next().ok_or("Hub 폴더를 확인할 수 없습니다.")?;
    if !is_admin() {
        return Err("관리자 권한 승인이 필요합니다.".into());
    }
    match unsafe { OpenProcess(PROCESS_SYNCHRONIZE, false, pid) } {
        Ok(process) => {
            let finished = unsafe { WaitForSingleObject(process, 15000) };
            let _ = unsafe { CloseHandle(process) };
            if finished != WAIT_OBJECT_0 {
                return Err("기존 Hub 런처가 종료되지 않았습니다.".into());
            }
        }
        Err(error) if error.code() == ERROR_INVALID_PARAMETER.to_hresult() => {}
        Err(error) => return Err(error.to_string()),
    }
    env::set_var("CCD_PORT", port.to_string());
    env::set_var("CCD_HUB_DIR", dir);
    Ok(())
}

pub fn show_startup_error(message: &str) {
    let text = wide(OsStr::new(message));
    unsafe { MessageBoxW(None, PCWSTR(text.as_ptr()), w!("Agent CLI Hub"), MB_ICONERROR) };
}
