use std::{io::ErrorKind, path::Path, time::Duration};

#[cfg(windows)]
pub fn process(script: &Path, port: u16, expected: u32, allow_relative: bool, owned: bool) -> Result<(), String> {
    use std::{os::windows::process::CommandExt, process::Command};
    let system = std::env::var_os("SystemRoot").ok_or("Windows SystemRoot is unavailable.")?;
    let output =
        Command::new(Path::new(&system).join("System32/WindowsPowerShell/v1.0/powershell.exe"))
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                include_str!("../verify-process.ps1"),
            ])
            .env("CCD_VERIFY_SCRIPT", script)
            .env("CCD_VERIFY_PORT", port.to_string())
            .env("CCD_VERIFY_PID", expected.to_string())
            .env("CCD_VERIFY_ALLOW_RELATIVE", if allow_relative { "1" } else { "0" })
            .env("CCD_VERIFY_LAUNCHER", if owned { std::process::id() } else { 0 }.to_string())
            .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
            .output()
            .map_err(|e| format!("Could not inspect port {port} ({e})."))?;
    if output.status.success() {
        if let Ok(pid) = String::from_utf8_lossy(&output.stdout)
            .trim()
            .parse::<u32>()
        {
            if pid > 0 && expected == pid {
                return Ok(());
            }
        }
    }
    eprintln!(
        "Hub process inspection for port {port}: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let reason = String::from_utf8_lossy(&output.stderr);
    let hint = if reason.contains("command line is unavailable") {
        "Windows에서 실행 경로를 읽지 못했습니다. 허브와 같은 권한으로 실행하세요."
    } else if reason.contains("expected loopback") {
        "포트 소유 프로세스가 변경되었습니다."
    } else {
        "실행 파일과 부모 프로세스를 확인할 수 없습니다."
    };
    Err(format!(
        "{} (포트 {port}) 확인 실패. {hint}",
        script.file_name().unwrap_or_default().to_string_lossy()
    ))
}

#[cfg(not(windows))]
pub fn process(_: &Path, _: u16, _: u32, _: bool, _: bool) -> Result<(), String> {
    Err("Hub process inspection requires Windows.".into())
}

pub async fn is_closed(port: u16) -> Result<bool, String> {
    match tokio::time::timeout(Duration::from_secs(4), tokio::net::TcpStream::connect(("127.0.0.1", port))).await {
        Ok(Err(error)) if error.kind() == ErrorKind::ConnectionRefused => Ok(true),
        Ok(Ok(_)) => Ok(false),
        Ok(Err(error)) => Err(format!("Could not check port {port} ({error}).")),
        Err(_) => Err(format!("Could not check port {port} before the connection timed out.")),
    }
}

pub async fn wait_closed(port: u16) -> Result<(), String> {
    let check = async {
        loop {
            match tokio::net::TcpStream::connect(("127.0.0.1", port)).await {
                Err(e) if e.kind() == ErrorKind::ConnectionRefused => return Ok(()),
                Err(e) => return Err(format!("Could not check port {port} ({e}).")),
                Ok(_) => tokio::time::sleep(Duration::from_millis(150)).await,
            }
        }
    };
    tokio::time::timeout(Duration::from_secs(8), check)
        .await
        .map_err(|_| format!("Port {port} is still listening after shutdown."))?
}
