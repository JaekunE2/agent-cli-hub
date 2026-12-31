use std::process::{Command, Stdio};

pub async fn run(window: tauri::WebviewWindow, local: bool) -> Result<(), String> {
    let picked = crate::bridge::pick_folder(window, None).await?
        .ok_or("폴더 선택을 취소했습니다.")?;
    let source = super::folder(&picked)?;
    let mut root = std::env::current_exe().map_err(|e| e.to_string())?;
    root.pop();
    let dir = root.join("hub");
    if !crate::integrity::packaged() || dir != crate::backend::directory()? {
        return Err("새 설치본에서만 가져올 수 있습니다.".into());
    }
    let status = tauri::async_runtime::spawn_blocking(move || {
        let executable = crate::integrity::importer(&root)?;
        let mut cmd = Command::new(executable);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        if local { cmd.arg("--local"); }
        cmd.arg(source).current_dir(dir)
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status()
    }).await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
    match status.code() {
        Some(0) => Ok(()),
        Some(2) => Err("설치본에 기존 데이터가 있어 가져오지 않았습니다.".into()),
        Some(3) => Err("선택한 폴더에 가져올 데이터가 없습니다.".into()),
        _ => Err("가져오지 못했습니다. 원본 데이터 형식과 설치 폴더 권한을 확인하세요.".into()),
    }
}
