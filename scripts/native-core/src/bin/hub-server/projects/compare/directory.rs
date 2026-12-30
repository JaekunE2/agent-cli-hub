use super::*;
use std::time::{Duration,Instant};
struct Preview{
    dir:tempfile::TempDir,seen:Instant,
}
static OPEN:LazyLock<Mutex<HashMap<String,Preview>>>=LazyLock::new(Default::default);
const TTL:Duration=Duration::from_secs(180);

pub(crate) fn candidate_directory(b:&V)->Option<PathBuf>{
    if ["sid","term","appId","scheduleRunId","startedAt"].iter().any(|k|!b[*k].is_null()){return None}
    let project=b["project"].as_str()?.to_owned();
    let task=b["task"].as_str()?.to_owned();
    let scope=Scope::project(Params::from([("project".into(),project),("task".into(),task)]),false).ok()?;
    materialize(scope,b)
}
pub(crate) fn candidate_chat_directory(b:&V,terms:&[V])->Option<(PathBuf,PathBuf)>{
    if ["project","task","appId","scheduleRunId"].iter().any(|k|!b[*k].is_null()){return None}
    let mut q=Params::new();
    for k in ["sid","term","startedAt"]{
        if !b[k].is_null(){
            let v=if let Some(s)=b[k].as_str(){s.to_owned()}else{b[k].as_u64()?.to_string()};
            q.insert(k.to_owned(),v);
        }
    }
    let scope=scope::chat::resolve(q,terms,false).ok()?;
    Some((PathBuf::from(&scope.cwd),materialize(scope,b)?))
}
fn materialize(scope:Scope,b:&V)->Option<PathBuf>{
    let (_,run)=record::load(&scope,false).ok()?;
    if !scope.matches(&run)||run["native"]!=1||!matches!(s(&run["state"]),"done"|"running"){return None}
    repo::trusted(&scope,&run).ok()?;
    let row=rows(&run["candidates"]).iter().find(|v|v["id"]==b["candidate"]&&v["commit"].is_string()&&
        matches!(s(&v["state"]),"checking"|"done"))?;
    let key=digest(json!([run["scope"],run["id"],row["id"],row["commit"],row["edits"]]).to_string().as_bytes());
    if let Some(item)=OPEN.lock().ok()?.get_mut(&key){
        item.seen=Instant::now();
        return Some(item.dir.path().to_owned())
    }
    repo::fresh(&scope,&run).ok()?;
    let data=repo::Input::gather(&scope,&run,"").ok()?;
    check::validate(&scope,&run,row,&data).ok()?;
    let dir=tempfile::Builder::new().prefix("hub-preview-candidate-").tempdir().ok()?;
    data.write(&scope,&row["edits"],dir.path()).ok()?;
    let mut open=OPEN.lock().ok()?;
    if open.len()>=12{return None}
    let handle=tokio::runtime::Handle::try_current().ok()?;
    if open.is_empty(){handle.spawn(expire());}
    let item=open.entry(key).or_insert(Preview{dir,seen:Instant::now()});
    Some(item.dir.path().to_owned())
}
async fn expire(){
    loop{
        tokio::time::sleep(TTL).await;
        let done=spawn_blocking(||{
            let Ok(mut open)=OPEN.lock()else{return true};
            let old:Vec<_>=open.extract_if(|_,item|item.seen.elapsed()>TTL).collect();
            let done=open.is_empty();
            drop(open);
            drop(old);
            done
        }).await.unwrap_or(true);
        if done{return}
    }
}
