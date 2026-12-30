use super::*;
use crate::{schedule::storage::digest,sessions::disk::File};
const FILE:&str="data/search-misses-v1.json";
const MAX:usize=4096;
const DAY:u64=86_400_000;
#[derive(Default)]
pub(super) struct Misses{
    keys:HashSet<String>,order:VecDeque<String>,day:u64,
    dirty:bool,saved:Option<Instant>
}
impl Misses{
    pub(super) fn scope(&mut self,f:&Filter)->String{
        let day=now()/DAY;
        if self.day!=day{
            *self=Self{day,..Default::default()};
            if let Some(v)=File::open(FILE).ok().and_then(|file|file.read().ok().flatten()).filter(|v|v["day"]==day){
                for k in rows(&v["keys"]).iter().filter_map(V::as_str).take(MAX){
                    if k.len()==64&&k.bytes().all(|b|b.is_ascii_hexdigit()){self.add(k.into())}
                }
                self.dirty=false;
            }
        }
        digest(json!([self.day,f.session,f.cwd,f.agent,f.role,f.after,f.since,f.until,f.auto,
            f.code,f.pattern.as_ref().map(|p|p.as_str()),f.terms]).to_string().as_bytes())
    }
    pub(super) fn contains(&self,k:&str)->bool{self.keys.contains(k)}
    pub(super) fn add(&mut self,k:String){
        if !self.keys.insert(k.clone()){return}
        self.order.push_back(k);
        if self.order.len()>MAX{
            if let Some(first)=self.order.pop_front(){self.keys.remove(&first);}
        }
        self.dirty=true;
    }
    pub(super) fn save(&mut self){
        if !self.dirty||self.saved.is_some_and(|t|t.elapsed()<Duration::from_secs(300)){return}
        self.saved=Some(Instant::now());
        self.dirty=false;
        let day=self.day;
        let keys=self.order.clone();
        tokio::task::spawn_blocking(move||{
            if let Ok(file)=File::open(FILE){let _=file.save(&json!({"day":day,"keys":keys}));}
        });
    }
}
// Only negative, fully scanned results. No message, query, path or session ID goes to disk.
pub(super) fn key(scope:&str,src:&Source,stamp:Stamp,p:&policy::Policy)->Option<String>{
    if !p.branches["msgEdits"][&src.id].is_null()||matches!(src.agent,"structured"|"gemini"){return None}
    let time=|at:SystemTime|at.duration_since(SystemTime::UNIX_EPOCH).ok().map(|t|t.as_nanos().to_string());
    Some(digest(json!([scope,src.agent,src.path.to_str()?,src.id,time(stamp.0)?,time(stamp.1)?,
        stamp.2,p.branches["titles"][&src.id]]).to_string().as_bytes()))
}

