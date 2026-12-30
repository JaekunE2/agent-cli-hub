use super::*;
use std::time::Duration;
mod asset;
mod select;
mod extract;
#[cfg(test)] mod tests;
pub(super) use extract::unpack;
pub(super) struct Release {
    pub bytes: Vec<u8>, pub hash: String, pub version: String
}
struct Latest {
    repo: String, token: Option<String>, asset: V, version: String
}

const LIMIT: u64 = 50 * 1024 * 1024;
fn failed() -> Fail { bad("GitHub 릴리스 접근 권한과 ZIP 정보를 확인하세요.") }

async fn metadata(e: &V, expected: &str) -> Result<Latest,Fail> {
    let repo = registry::repo(text(&e["repo"])).ok_or_else(invalid)?;
    let token = if e["private"] == true {
        Some(feed::github::private().await.ok_or_else(||
                bad("비공개 저장소는 GitHub 계정 설정이 필요합니다."))?)
    } else { None };
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let mut req = crate::relay::http_client().ok_or_else(unavailable)?.get(url)
        .header("user-agent","Agent-CLI-Hub").header("accept","application/vnd.github+json")
        .timeout(Duration::from_secs(10));
    if let Some(t) = &token { req = req.bearer_auth(t); }
    let res = req.send().await.map_err(|_|failed())?;
    let release=if res.status()==Code::FORBIDDEN&&token.is_none(){
        feed::github::metadata(&res,1024*1024).await.ok_or_else(failed)?.0
    }else{
        disk::parse(&asset::body(res,1024*1024).await?).ok_or_else(failed)?
    };
    let asset = select::pick(&release, e, expected)?.clone();
    let version = text(&release["tag_name"]).chars().take(120).collect();
    Ok(Latest { repo, token, asset, version })
}

pub(in crate::store) async fn latest(e: &V) -> Option<(String,String)> {
    let info = metadata(e, "").await.ok()?;
    Some((text(&info.asset["digest"]).to_owned(), info.version))
}

pub(super) async fn download(e: &V, expected: &str) -> Result<Release,Fail> {
    let info = metadata(e, expected).await?;
    let bytes = tokio::time::timeout(Duration::from_secs(35),
        asset::download(&info.asset, &info.repo, info.token)).await.map_err(|_| failed())??;
    select::verify(&info.asset, bytes, info.version)
}

#[cfg(test)]
pub(super) fn sample() -> Release {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let bytes = STANDARD.decode("UEsDBBQAAAAAAAAAIQDWQZJ1QAAAAEAAAAARAAAAZGVtby1hcHAvYXBwLmpzb257ImlkIjoiZGVtby1hcHAiLCJuYW1lIjoiRGVtbyIsInR5cGUiOiJjb21tYW5kIiwidmVyc2lvbiI6IjEuMCJ9UEsBAhQAFAAAAAAAAAAhANZBknVAAAAAQAAAABEAAAAAAAAAAAAAAAAAAAAAAGRlbW8tYXBwL2FwcC5qc29uUEsFBgAAAAABAAEAPwAAAG8AAAAAAA==").unwrap();
    Release { hash:format!("sha256:{}",digest(&bytes)), bytes, version:"v1.0".into() }
}
