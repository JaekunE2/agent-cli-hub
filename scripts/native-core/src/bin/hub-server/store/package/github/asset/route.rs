use super::*;

fn valid(url: &Url) -> bool {
    url.scheme() == "https" && url.port().is_none() && url.username().is_empty()
        && url.password().is_none() && url.fragment().is_none()
}

pub(super) fn start(asset: &V, repo: &str, private: bool) -> Result<Url,Fail> {
    let (host, field, prefix) = if private {
        ("api.github.com", "url", format!("/repos/{repo}/releases/assets/"))
    } else {
        ("github.com", "browser_download_url", format!("/{repo}/releases/download/"))
    };
    let url = Url::parse(text(&asset[field])).map_err(|_| failed())?;
    let path = url.path().to_ascii_lowercase();
    let suffix = path.strip_prefix(&prefix).filter(|s| !s.is_empty()).ok_or_else(failed)?;
    if !valid(&url) || url.host_str() != Some(host) ||
        (private && !suffix.bytes().all(|b| b.is_ascii_digit())) {
        return Err(failed());
    }
    Ok(url)
}

pub(super) fn next(from: &Url, location: &str) -> Result<Url,Fail> {
    if location.trim().is_empty() { return Err(failed()); }
    let url = from.join(location).map_err(|_| failed())?;
    if !valid(&url) ||
        !matches!(url.host_str(), Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com")) {
        return Err(failed());
    }
    Ok(url)
}
