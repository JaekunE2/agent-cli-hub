use super::*;

// An old launcher must never run a replaced binary or attach to a different terminal host.
async fn verify_host(dir: &Path, owner: Owner) -> Result<(), String> {
    let root = dir.parent().ok_or("Missing installation root")?.to_owned();
    let tty = tauri::async_runtime::spawn_blocking(move || {
        crate::integrity::verified_runtime(&root, "runtime/hub-server.exe")?;
        crate::integrity::verified_runtime(&root, "runtime/ptyhost.exe")
    }).await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
    check(&tty, owner.port, owner.host, false, false).await?;
    if crate::linked::active().is_some() || !verify::is_closed(7777).await? {
        return Err("기존 서버 또는 사용 중인 포트가 확인됐습니다.".into());
    }
    Ok(())
}

pub(super) async fn run(owner: Owner, source: &str) -> Result<Child, String> {
    let dir = backend::directory()?;
    verify_host(&dir, owner).await?;
    backend::launch(&dir, 7777, Some((owner.port, owner.host)), Some(source))
}

pub(crate) async fn reattach(dir: &Path, id: u32, clean: bool, port: u16) -> Result<Option<(u16,u32)>, String> {
    if !crate::integrity::packaged() || port != 7777 { return Ok(None); }
    let Some(owner) = previous(id, clean) else { return Ok(None); };
    verify_host(dir, owner).await?;
    Ok(Some((owner.port, owner.host)))
}
