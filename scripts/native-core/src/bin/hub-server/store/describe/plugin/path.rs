use super::*;

pub(super) fn safe_name(s: &str) -> bool {
    let name = s.split('.').next().unwrap_or("").trim_end().to_ascii_lowercase();
    !matches!(name.as_str(), "con"|"prn"|"aux"|"nul"|"conin$"|"conout$") &&
        !name.strip_prefix("com").or_else(|| name.strip_prefix("lpt"))
            .is_some_and(|n| n.len() == 1 && n.as_bytes()[0].is_ascii_digit())
}

fn error() -> Fail { bad("플러그인 경로 또는 파일을 확인하세요.") }

pub(super) fn relative(rel: &str) -> Result<std::path::PathBuf, Fail> {
    let path = registry::relative(rel).ok_or_else(error)?;
    if !path.components().any(|part| matches!(part,std::path::Component::Normal(_))) ||
        rel.split(['\\','/']).any(|part| !safe_name(part)) { return Err(error()); }
    Ok(path)
}

fn check(root: &Path, value: &V) -> Result<(), Fail> {
    let file = root.join(relative(text(value))?);
    if !crate::library::files::directory(file.parent().ok_or_else(error)?).map_err(|_| error())? {
        return Err(error());
    }
    let m = file.symlink_metadata().map_err(|_| error())?;
    crate::archive::file::checked(&file,m.len()).ok_or_else(error)?;
    Ok(())
}

pub(super) fn files(root: &Path, man: &V) -> Result<(), Fail> {
    for key in ["server","cli"] {
        if let Some(v) = man.get(key) { check(root,v)?; }
    }
    for key in ["scripts","styles","assets"] {
        if let Some(list) = man.get(key) {
            for item in list.as_array().ok_or_else(error)? { check(root,item)?; }
        }
    }
    Ok(())
}
