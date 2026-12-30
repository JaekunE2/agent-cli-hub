use super::*;
use crate::git_review::forge_git as git;
pub(in crate::projects) mod repository;
pub(in crate::projects) mod paths;
mod preview;
mod check;
mod apply;
mod batch;
pub(super) use repository::approved;
pub(in crate::projects) mod ticket;
mod verify;
mod window;
pub(in crate::projects) mod resolve;
pub(super) async fn request(h:Hub,b:V,remote:bool)->Reply{
    if remote&&(b.get("resolveMerge").is_some()||b.get("confirmMerge").is_some()||b.get("mergeTaskIds").is_some()){return deny((StatusCode::FORBIDDEN,"허브 PC에서만 반영할 수 있습니다."))}
    if b.get("resolveMerge").is_some(){
        return resolve::request(h,b).await.map(ok).unwrap_or_else(|e|e)
    }
    let result=spawn_blocking(move||read(&h,&b,remote)).await.unwrap_or_else(|_|Err(deny(IO)));
    result.map(ok).unwrap_or_else(|e|e)
}
fn read(h:&Hub,b:&V,remote:bool)->Output{
    let (_,d)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&d,b).map_err(deny)?;
    let p=&d["projects"][i];
    let t=&p["tasks"][j];
    if b.get("confirmMerge").is_some(){
        let item=ticket::consume(p,t,b,"confirmMerge")?;
        return apply::run(h,b,&item)
    }
    let join=!remote&&b["mergeTaskIds"].is_null()&&window::open(p,t,now());
    let v=batch::plan(p,t,&b["mergeTaskIds"])?;
    if join&&v["ready"]==true&&v["already"]!=true{
        let (_,latest)=transaction::open().map_err(deny)?;
        let (a,k)=record::find(&latest,b).map_err(deny)?;
        let next=&latest["projects"][a];
        let task=&next["tasks"][k];
        if next!=p{
            if task!=t||next["cwd"]!=p["cwd"]{return Err(changed())}
            return preview::response(h,next,task,check::preview(next,task)?,false)
        }
    }
    preview::response(h,p,t,v,remote)
}
