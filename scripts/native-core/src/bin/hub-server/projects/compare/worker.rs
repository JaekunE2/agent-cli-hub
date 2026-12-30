use super::*;
mod job;
mod generate;
mod task;
mod save;
pub(super) use job::Job;
struct Work{
    h:Hub,scope:Scope,run:V,data:repo::Input,write:Mutex<()>,_lease:record::Lease
}
pub(super) fn start(h:Hub,scope:Scope,mut run:V,data:repo::Input,jobs:Vec<Job>,lease:record::Lease){
    run["candidates"]=V::Null;
    let ctx=Arc::new(Work{h,scope,run,data,write:Mutex::new(()),_lease:lease});
    tokio::spawn(async move{
        let mut tasks=tokio::task::JoinSet::new();
        let mut jobs=jobs.into_iter();
        loop{
            while tasks.len()<2{
                let Some(job)=jobs.next()else{break};
                tasks.spawn(task::execute(ctx.clone(),job));
            }
            if tasks.join_next().await.is_none(){break}
        }
        let _=spawn_blocking(move||ctx.finish()).await;
    });
}
