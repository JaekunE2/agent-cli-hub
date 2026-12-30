use super::*;

fn rejected()->Fail{fail(Code::CONFLICT,"자동 설치 대상 또는 업데이트 정책이 변경됐습니다.")}
pub(super) fn policy(old:&V,source:&V)->Result<(),Fail>{
    let db=disk::snapshot("app-updates.json")?.1;
    let item=&db["apps"][text(&old["id"])];
    if !updates::eligible(item,&old["storeSource"])||item["available"]["digest"]!=source["digest"]{
        return Err(rejected())
    }
    Ok(())
}

pub(in crate::store) async fn automatic(entry:V,old:V,sources:V,expected:String)->Result<(),Fail>{
    let from=&old["storeSource"];
    let name=text(&from["manifestId"]);
    if name.is_empty()||from["repo"]!=entry["repo"]||from["key"]!=entry["key"]
        ||!entry["local"].is_null()||!from["digest"].is_string()||from["digest"]==expected{
        return Err(bad("자동 설치 전 설치본의 앱 ID와 출처를 확인하세요."))
    }
    let release=github::download(&entry,&expected).await?;
    activate(entry,old,sources,expected,release).await
}
async fn activate(entry:V,old:V,sources:V,expected:String,release:github::Release)->Result<(),Fail>{
    let before=old.clone();
    let pkg=spawn_blocking(move||prepare::stage(entry,Some(release),&before)).await.map_err(|_|unavailable())??;
    if pkg.source["digest"]!=expected||pkg.app["id"]!=old["id"]{return Err(rejected())}
    // Do not let a previously passive app gain a new installation script or plugin without review.
    let prior=Path::new(text(&old["cwd"])).join("setup.ps1");
    if text(&pkg.app["hubPlugin"])!=text(&old["hubPlugin"])
        ||pkg.review["hasSetup"]==true&&!crate::settings::check(&prior,false).unwrap_or(false){
        return Err(bad("새 설치 스크립트나 플러그인은 설치 내용을 먼저 확인하세요."))
    }
    install::commit(pkg,json!({}),old,sources,true).await?;
    Ok(())
}
#[cfg(test)]mod tests;
