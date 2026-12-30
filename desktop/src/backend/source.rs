// Resolve a native development build independently of the packaged launcher.
// build.rs excludes this module entirely when building from a payload manifest.
use super::*;

pub(super) fn directory() -> Result<PathBuf, String> {
    let missing = "Could not find hub/public/index.html. Set CCD_HUB_DIR to the existing hub folder.";
    let is_hub = |dir: &Path| dir.join("public/index.html").is_file() && dir.join("public/app.js").is_file();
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

pub(super) fn runtime_dir(dir: &Path) -> Result<PathBuf, String> {
    let profiles = if cfg!(debug_assertions) { ["debug", "release"] } else { ["release", "debug"] };
    let has_bins = |folder: &Path| {
        folder.join("hub-server.exe").is_file() && folder.join("ptyhost.exe").is_file()
    };
    let find_in = |root: &Path| {
        let bin = root.join("dist").join("native-target");
        profiles
            .iter()
            .map(|profile| bin.join(profile))
            .chain(std::iter::once(root.join("runtime")))
            .find(|folder| has_bins(folder))
    };
    if let Some(root) = dir.parent() {
        if let Some(folder) = find_in(root) {
            return Ok(folder);
        }
    }
    #[cfg(test)]
    if let Some(root) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
        if let Some(folder) = find_in(root) {
            return Ok(folder);
        }
    }
    Err("Build hub-server and ptyhost in dist/native-target first.".into())
}

pub(super) fn command(dir: &Path) -> Result<Command, String> {
    let folder = runtime_dir(dir)?;
    let mut command = Command::new(folder.join("hub-server.exe"));
    command.env("CCD_NATIVE_RELAY", "1").env("HUB_DIR", dir);
    Ok(command)
}
