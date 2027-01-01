use super::*;
mod progress;
mod trace;
mod question;
mod smart;
mod finish;
mod notice;

static ACTIVE: LazyLock<Mutex<HashMap<String,Arc<Job>>>> = LazyLock::new(Mutex::default);
pub struct Live {
    doc: V,
    raw: String,
    pub question:Option<question::Pending>,
    pub partial: String,
    pub units: usize,
    pub tools: Vec<V>,
    pub provider_report:V,
    pub seq: u64,
    pub phase: &'static str,
}
pub struct Job {
    id: String,
    remote: bool,
    pub(super) interactive:bool,
    cli: bool,
    live: Mutex<Live>,
    tracker: std::sync::OnceLock<crate::history::smart::Tracker>,
    pub changed: watch::Sender<u64>,
    stop: watch::Sender<bool>,
    changes: watch::Sender<()>,
}
pub fn active(id: &str) -> Result<Option<Arc<Job>>> {
    Ok(ACTIVE.lock().map_err(|_| IO)?.get(id).cloned())
}
// Snapshot identities first. Never hold the registry lock while reading a job.
pub(crate) fn project_states() -> Vec<(String, String, String, &'static str)> {
    let jobs = match ACTIVE.lock() {
        Ok(map) => map.values().filter(|job| !job.remote).cloned().collect::<Vec<_>>(),
        Err(_) => return vec![],
    };
    jobs.into_iter().filter_map(|job| {
        let live = job.live.lock().ok()?;
        let doc = &live.doc;
        if !doc["projectReceipt"].is_string() || doc["projectReadOnly"] != true { return None }
        let state = if *job.stop.borrow() { "stopping" }
            else if live.question.is_some() { "waiting" } else { "working" };
        let pair = (doc["projectId"].as_str()?.to_owned(), doc["taskId"].as_str()?.to_owned());
        drop(live);
        disk::check(&job.id).ok()?;
        Arc::ptr_eq(&job, &active(&job.id).ok()??)
            .then(|| (pair.0, pair.1, job.id.clone(), state))
    }).collect()
}
pub(super) fn detached(doc: V,remote: bool,explicit: bool) -> Result<Arc<Job>> {
    let id = text(&doc["id"]).to_owned();
    let cli = doc["agent"] != "local";
    if cli && (!explicit || remote) {return Err(cli::DENIED)}
    let live = Live{doc,question:None,raw:String::new(),partial:String::new(),units:0,tools:vec![],provider_report:V::Null,seq:0,phase:""};
    let job = Arc::new(Job{id,remote,cli,interactive:explicit&&!remote,tracker:Default::default(),live:Mutex::new(live),changed:watch::channel(0).0,
        stop:watch::channel(false).0,changes:watch::channel(()).0});
    Ok(job)
}
fn register(doc: V,remote: bool,explicit: bool) -> Result<Arc<Job>> {
    let job = detached(doc,remote,explicit)?;
    ACTIVE.lock().map_err(|_| IO)?.insert(job.id.clone(),job.clone());
    Ok(job)
}
pub fn begin(h: Hub,doc: V,remote: bool,explicit: bool) -> Result<Arc<Job>> {
    let lease=crate::activity::begin(&h,"API 대화").ok_or(IO)?;
    let job = register(doc,remote,explicit)?;
    let active=job.clone();
    tokio::spawn(async move{let _lease=lease;drive(h,active).await;});
    Ok(job)
}

async fn drive(h: Hub,mut job: Arc<Job>) {
    let mut shutdown = h.stop.subscribe();
    loop {
        let mut cancelled = job.stop.subscribe();
        job.start_smart(&h,None).await;
        let exiting = *cancelled.borrow() || *shutdown.borrow();
        let result = if exiting {Ok(())} else if job.cli {
            // The shared CLI launcher owns its child until exit. Do not detach it on stop.
            provider::call(&h,&job).await
        } else {
            tokio::select! {
                _ = cancelled.changed() => Ok(()),
                _ = shutdown.changed() => Ok(()),
                r = provider::call(&h,&job) => r,
            }
        };
        // Dropping a local provider future does not cancel its blocking task.
        // Persist only after this job's approved changes have recorded their outcome.
        job.changes.closed().await;
        let ok=result.is_ok();
        let current = job.clone();
        let stopped = *cancelled.borrow() || *shutdown.borrow();
        let next = spawn_blocking(move||{
            current.end_smart(stopped,result.is_ok());
            finish::save(&current,stopped,result)
        }).await;
        job.changed.send_modify(|i|*i+=1);
        if matches!(&next,Ok(Ok(None))){
            let status=if stopped||*job.stop.borrow(){"stopped"}else if ok{"done"}else{"failed"};
            job.notice(status,&h.auth.token);
        }
        crate::events::publish(&h.bus,"recent",&json!({}));
        if matches!(&next,Ok(Ok(None))) && job.live.lock().is_ok_and(|live|live.doc["projectReceipt"].is_string()){
            crate::projects::plan::api_finished(&h,&job.id);
        }
        if let Ok(Ok(Some(other))) = next {job = other} else {break}
    }
}
