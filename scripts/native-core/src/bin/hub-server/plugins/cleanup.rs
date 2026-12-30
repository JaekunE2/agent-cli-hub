use super::*;
use std::{path::{Path as FsPath,PathBuf},sync::atomic::{AtomicUsize,Ordering},time::Duration};
use crate::library::files;
mod options;
mod worker;
mod overview;
mod reports;
mod scan;
mod approval;
mod archive;
mod schedule;
pub(super) use schedule::start;
const DIR:&str="data/plugins/hub-cleanup";
const DB:&str="data/plugins/hub-cleanup/state.json";
const REPORTS:&str="data/plugins/hub-cleanup/reports";
const INVALID:Failure=(Code::CONFLICT,"정리 설정이나 보고서가 바뀌었습니다. 다시 검사하세요.");
static PENDING:AtomicUsize=AtomicUsize::new(0);
static BUSY:Mutex<()>=Mutex::new(());

pub(super) fn init(cfg:&V){
    if cfg["hubCleanup"]["rules"].is_array(){let _=load();}
}
pub(super) fn status()->V{json!({"pending":PENDING.load(Ordering::Relaxed)})}

fn load()->Result<V>{
    let state=File::open(DB)?.read()?.unwrap_or(json!({"last":null,"pending":[],"history":[]}));
    if !state["pending"].is_array()||!state["history"].is_array(){return Err(IO)}
    PENDING.store(rows(&state["pending"]).len(),Ordering::Relaxed);
    Ok(state)
}
fn save(s:&V)->Result<()>{
    File::open(DB)?.save(s)?;
    PENDING.store(rows(&s["pending"]).len(),Ordering::Relaxed);
    Ok(())
}
fn note(s:&mut V,msg:String)->Result<()>{
    let logs=s["history"].as_array_mut().ok_or(IO)?;
    logs.insert(0,json!({"at":crate::usage::millis(),"msg":msg}));
    logs.truncate(50);
    save(s)
}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/cleanup",get(overview::main))
        .route("/api/cleanup/report",get(reports::show))
        .route("/api/cleanup/archive",get(archive::status))
        .route("/api/cleanup/{*op}",post(edit))
}

async fn edit(State(h):State<Hub>,headers:HeaderMap,Path(op):Path<String>,Json(b):Json<V>)->Reply{
    if h.port!=7777||!crate::sessions::local(&headers){return reply(Err(DENIED))}
    reply(task(move||options::apply(&op,b)).await)
}
