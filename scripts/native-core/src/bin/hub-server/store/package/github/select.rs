use super::*;

pub(super) fn pick<'a>(release: &'a V, entry: &V, expected: &str) -> Result<&'a V, Fail> {
    let zips: Vec<_> = rows(&release["assets"]).iter().filter(|a|
        a["state"] == "uploaded" && text(&a["name"]).to_ascii_lowercase().ends_with(".zip")
    ).collect();
    let name = text(&entry["asset"]);
    let share = |a: &V| text(&a["name"]).to_ascii_lowercase().contains("-share-");
    let portable = zips.iter().any(|a| share(a));
    let mut entries = zips.into_iter().filter(|a|
        if name.is_empty() { !portable || share(a) } else { a["name"] == name });
    let asset = entries.next().ok_or_else(failed)?;
    if entries.next().is_some() { return Err(bad("설치할 ZIP 파일 이름을 지정하세요.")); }
    let hash = text(&asset["digest"]);
    let sha = hash.strip_prefix("sha256:").filter(|s| s.len() == 64 &&
        s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))).ok_or_else(failed)?;
    if !asset["size"].as_u64().is_some_and(|n| (1..=LIMIT).contains(&n)) { return Err(failed()); }
    let pin = text(&entry["sha256"]);
    if (!pin.is_empty() && sha != pin) || (!expected.is_empty() && expected != hash) {
        return Err(conflict());
    }
    Ok(asset)
}

pub(super) fn verify(asset: &V, bytes: Vec<u8>, version: String) -> Result<Release,Fail> {
    if bytes.is_empty() || bytes.len() as u64 > LIMIT || asset["size"] != bytes.len() as u64 {
        return Err(failed());
    }
    let hash = format!("sha256:{}",digest(&bytes));
    if asset["digest"] != hash { return Err(bad("ZIP 파일의 SHA-256이 일치하지 않습니다.")); }
    Ok(Release { bytes, hash, version })
}
