use super::*;
use std::path::{Path,PathBuf};
mod copy;
pub(in crate::projects) mod chat;
pub(in crate::projects) mod git;
mod paths;
mod create;
mod direct;
mod results;
pub(super) mod repository;
mod finalize;
mod query;
pub(in crate::projects) mod runs;
mod changes;
mod preview;
mod release;
pub(crate) use release::confirmed_versions;
pub(in crate::projects) use changes::attach;
pub(in crate::projects) use release::read as release_state;
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/projects/task-result-file",get(preview::show))
        .route("/api/projects/version-release",get(crate::projects::details::local).post(release::save)
            .layer(axum::extract::DefaultBodyLimit::max(2048)))
}
pub(in crate::projects) use query::read;
pub(in crate::projects) use direct::save;
pub(in crate::projects) use paths::root;
pub(super) use create::prepare;
fn invalid()->Reply{fail(StatusCode::BAD_REQUEST,"프로젝트와 버전 번호, 보관 폴더를 확인하세요.")}
fn io()->Reply{fail(StatusCode::CONFLICT,"버전 파일을 복사할 수 없습니다. 원본과 보관 경로를 확인하세요.")}
#[derive(Default)]
pub(super) struct Staged(Vec<tempfile::TempDir>);
impl Staged{
    pub(super) fn persist(self){for dir in self.0{let _=dir.keep();}}
}
pub(super) fn propose(p:&V,source:&str,request:&str)->Result<String>{
    let versions=rows(&p["versions"]);
    let number=if request=="next"{
        let latest=versions.iter().map(|v|paths::number(text(&v["number"]))).collect::<Result<Vec<_>>>()?
            .into_iter().max();
        match latest{Some([a,b,c])=>format!("{a}.{b}.{}",c+1),None=>"1.0.0".into()}
    }else{request.to_owned()};
    let num=paths::number(&number)?;
    if versions.iter().any(|v|v["number"]==number)||!source.is_empty()&&num<=paths::number(source)?{
        return Err(fail(StatusCode::CONFLICT,"기준 버전보다 높고 아직 등록되지 않은 번호를 선택하세요."))
    }
    Ok(number)
}
fn run_folder(root:&Path,p:&V,r:&V)->Result<(String,String)>{
    let project=text(&p["id"]);
    if project.is_empty()||project.len()>80||!project.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-')){
        return Err(invalid())
    }
    let id=text(&r["id"]);
    let phase=text(&r["phase"]);
    if !paths::key(id)||!matches!(phase,"start"|"finish")||!rows(&p["fileRuns"]).iter().any(|v|
        v["id"]==id&&v["startedAt"].is_number()&&(phase=="start"||v["finishedAt"].is_number())){return Err(invalid())}
    let dir=root.join("snapshots").join(text(&p["id"])).join(id).join(phase);
    Ok((dir.to_str().ok_or_else(io)?.into(),String::new()))
}
