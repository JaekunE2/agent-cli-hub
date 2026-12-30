use super::*;
use evidence::sources::privacy;
pub(in crate::projects) mod stage;
mod sections;
mod answer;
mod files;
mod confirm;
#[cfg(test)]mod tests;
use stage::Stage;
use files::Merge;
pub(super) use confirm::commit;
pub(super) mod clean;
fn blocked()->Reply{conflict("충돌 구간이나 해결안을 안전하게 확인할 수 없습니다. Git에서 직접 검토하세요.")}
pub(super) fn target(p:&V,t:&V,v:&V)->Option<V>{
    if !matches!(v["conflicts"].as_u64(),Some(1..=64))||t["scopeAlert"].is_object()||
        t["lastRun"].is_object()&&t["lastRun"]["endedAt"].is_null(){return None}
    let dir=text(&p["cwd"]);
    let role=if !p["execution"]["merge"].is_null(){p["execution"]["merge"].clone()}
        else{crate::projects::plan::harness::role("merge")?};
    let target=settings::clean_target(&role,false)?;
    if !matches!(text(&target["agent"]),"local"|"claude-api"|"codex"|"claude")||!repository::clean(dir){return None}
    paths::list(dir,text(&v["common"]),text(&v["commit"]),t)?;
    Some(target)
}
fn begin(h:&Hub,b:&V)->std::result::Result<(V,Vec<V>),Reply>{
    let (_,d)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&d,b).map_err(deny)?;
    let p=&d["projects"][i];
    let t=&p["tasks"][j];
    let item=ticket::consume(p,t,b,"resolveMerge")?;
    let v=check::preview(p,t)?;
    if item["preview"]!=v||Some(&item["extra"])!=target(p,t,&v).as_ref(){return Err(changed())}
    let stage=Stage::new(text(&p["cwd"]),false).ok_or_else(blocked)?;
    let merge=Merge::read(&stage,&v,t,&h.auth.token).ok_or_else(blocked)?;
    Ok((item,merge.input))
}
pub(super) async fn request(h:Hub,b:V)->Output{
    static BUSY:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let _permit=BUSY.try_acquire().map_err(|_|conflict("다른 해결안을 확인 중입니다. 잠시 후 다시 시도하세요."))?;
    let (x,y)=(h.clone(),b.clone());
    let (item,input)=spawn_blocking(move||begin(&x,&y)).await.map_err(|_|deny(IO))??;
    let answer=answer::ask(h.clone(),&item["extra"],&input).await?;
    spawn_blocking(move||confirm::show(&h,&b,&item,&answer,&input)).await.map_err(|_|deny(IO))?
}
