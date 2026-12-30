use super::*;
struct Run{key:String,ids:Vec<String>,at:Instant}
static RUNS:Mutex<VecDeque<Run>>=Mutex::new(VecDeque::new());

// Freeze order only. Re-resolve paths and access rights on every page.
pub(super) fn page(list:Vec<Source>,q:&Params)->Result<(Vec<Option<Source>>,Option<String>,usize)>{
    let cursor=q.get("cursor").and_then(|s|s.parse::<usize>().ok()).unwrap_or(0);
    let mut runs=RUNS.lock().map_err(|_|IO)?;
    runs.retain(|r|r.at.elapsed()<Duration::from_secs(180));
    if let Some(key)=q.get("order").filter(|v|!v.is_empty()){
        if let Some(run)=runs.iter_mut().find(|r|r.key==*key){
            run.at=Instant::now();
            let mut current:HashMap<_,_>=list.into_iter().map(|s|(s.id.clone(),s)).collect();
            let rows=run.ids.iter().map(|id|current.remove(id)).collect();
            return Ok((rows,Some(run.key.clone()),cursor))
        }
    }
    let reset=q.get("order").is_some_and(|v|!v.is_empty());
    let mut order=None;
    if list.len()>1&&list.len()<=65536{
        let key=crate::auth::random().map_err(|_|IO)?;
        let ids=list.iter().map(|s|s.id.clone()).collect();
        runs.push_front(Run{key:key.clone(),ids,at:Instant::now()});
        let mut left=65536;
        runs.retain(|r|{if r.ids.len()>left{return false}left-=r.ids.len();true});
        runs.truncate(16);
        order=Some(key);
    }
    Ok((list.into_iter().map(Some).collect(),order,if reset{0}else{cursor}))
}
