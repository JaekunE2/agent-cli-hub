use super::*;
pub(super) async fn run(h:Hub,path:&str,b:V,remote:bool)->Reply{
    match (path,remote){
        ("/api/projects/start",true)=>crate::projects::remote::write(h,path,b).await,
        ("/api/projects/start",false)=>edit::run::begin(h,b,true).await,
        ("/api/projects/leader",true)=>leader::relay(h,b).await,
        ("/api/projects/leader",false)=>leader::submit(h,b,false,false).await,
        ("/api/projects/plan"|"/api/projects/subtasks",true)=>super::super::remote(h,path,b).await,
        ("/api/projects/plan"|"/api/projects/subtasks",false)=>request(h,path,b,false).await,
        _=>bad()
    }
}
