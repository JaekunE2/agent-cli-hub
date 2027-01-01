use super::*;
use turns::Source;
mod events;
#[derive(Default)]
pub(super) struct Batch(Vec<(u64,events::Sample)>);

#[derive(Default,serde::Deserialize,serde::Serialize)]
struct State{
    pos:u64,latest:Option<(u64,u64)>,latched:bool,reset:bool,
    crossings:u64,notes:Vec<String>
}
fn path(dir:&Path,id:&str)->PathBuf{dir.join(format!(".context-{}.json",hash(id)))}
fn load(dir:&Path,id:&str)->Option<State>{
    match files::read(&path(dir,id),4096).ok()?{
        Some(buf)=>{
            let mut c:State=serde_json::from_slice(&buf).ok()?;
            c.notes.truncate(3);
            c.notes.retain(|n|notes::ID.is_match(n)&&history::files::plain(&dir.join(n)).is_some_and(|m|m.is_file()));
            Some(c)
        }
        None=>Some(State::default())
    }
}
pub(in crate::project_memory) fn status(dir:&Path,id:&str)->V{
    let c=load(dir,id).unwrap_or_default();
    let label=match c.latest{
        None if c.reset=>"reset",None=>"unavailable",Some(_) if c.latched=>"high",Some(_)=>"below"
    };
    json!({"state":label,"used":c.latest.map(|v|v.0),"limit":c.latest.map(|v|v.1),
        "crossings":c.crossings,"references":c.notes.len()})
}
pub(super) fn checkpoint(dir:&Path,id:&str)->Vec<String>{
    if id.is_empty(){return vec![]}
    load(dir,id).map(|s|s.notes).unwrap_or_default()
}

// Freeze references to completed, already consented summaries. Never duplicate
// their text, resurrect deleted notes, or backfill a previously disabled turn.
pub(super) fn refresh(src:&Source,b:&V,root:&Option<PathBuf>,token:&str,batch:Batch)->Option<()>{
    if batch.0.is_empty(){return None}
    let _guard=GATE.blocking_lock();
    let s=Store::load(b).ok()?;
    let id=&src.id;
    if &s.root!=root||!auto::enabled(&s,id)||!lookup::Scope::new(&s,b).ok()?.current(id){return None}
    let dir=s.dir(false).ok()??;
    let mut c=load(&dir,id)?;
    let truncated=c.pos>src.file()?.metadata().ok()?.len();
    if truncated{c=State::default()}
    let previous=(c.pos,c.crossings);
    c.observe(&batch.0);
    if !truncated&&previous.0==c.pos{return Some(())}
    if previous.1!=c.crossings{
        c.notes=catalog::completed(&dir,id,token)?;
    }
    files::atomic(&path(&dir,id),&serde_json::to_vec(&c).ok()?).ok()
}
