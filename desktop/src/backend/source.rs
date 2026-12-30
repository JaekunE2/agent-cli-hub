// Source checkouts retain the developer server while its routes are being ported.
// build.rs excludes this module entirely when building from a payload manifest.
use super::*;

pub(super) fn directory() -> Result<PathBuf, String> {
    let missing = "Could not find hub/server.js. Set CCD_HUB_DIR to the existing hub folder.";
    let is_hub = |dir: &Path| dir.join("server.js").is_file() && dir.join("ptyhost.js").is_file();
    if let Some(path) = env::var_os("CCD_HUB_DIR") {
        let path = PathBuf::from(path);
        return if path.is_absolute() && is_hub(&path) {
            Ok(path)
        } else {
            Err(missing.into())
        };
    }
    let executable = env::current_exe().ok();
    let cwd = env::current_dir().ok();
    executable
        .as_deref()
        .and_then(Path::parent)
        .iter()
        .copied()
        .chain(cwd.as_deref())
        .flat_map(Path::ancestors)
        .flat_map(|dir| [dir.join("hub"), dir.to_owned()])
        .find(|dir| is_hub(dir))
        .ok_or_else(|| missing.into())
}

pub(super) fn command(dir: &Path) -> Result<Command, String> {
    let search = env::var_os("PATH").ok_or("Missing PATH")?;
    let node = env::split_paths(&search)
        .filter(|dir| dir.is_absolute())
        .map(|dir| dir.join(if cfg!(windows) { "node.exe" } else { "node" }))
        .find(|path| path.is_file())
        .ok_or("Install Node.js to run Hub from source.")?;
    let mut command = Command::new(node);
    command.arg("--use-system-ca").arg(dir.join("server.js"));
    Ok(command)
}
