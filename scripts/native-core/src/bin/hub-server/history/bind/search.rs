use super::*;
use std::{collections::BTreeSet,env,fs,path::{Path,PathBuf},time::UNIX_EPOCH};
pub(super) struct Scan{pub probe:V,root:PathBuf,days:BTreeSet<PathBuf>,
    seen:std::collections::HashMap<PathBuf,(u64,std::time::SystemTime)>}

pub(super) fn root(account:Option<&str>)->Option<PathBuf>{
    if let Some(id)=account.filter(|id|!id.is_empty()&&*id!="default"){
        let root=crate::store::accounts::codex_home(id)?;
        return Some(crate::store::accounts::profile::shared(&root).unwrap_or(root))
    }
    env::var_os("CODEX_HOME").map(PathBuf::from).or_else(||
        env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).map(|s|PathBuf::from(s).join(".codex")))
}
impl Scan{
    pub fn new(probe:V)->Option<Self>{
        if probe["agent"]=="agy"{
            let root=agy::root(&probe)?;
            return Some(Self{probe,root,days:BTreeSet::new(),seen:Default::default()})
        }
        let root=root(probe["account"].as_str())?;
        if !root.is_absolute(){return None}
        let base=root.join("sessions");
        let mut days=BTreeSet::new();
        // Include adjacent UTC dates for local-time filenames and midnight launches.
        for at in [probe["spawned"].as_i64()?,probe["at"].as_i64()?]{
            for offset in [-86400000,0,86400000]{
                let iso=crate::schedule::iso(at.checked_add(offset)?).ok()?;
                days.insert(base.join(&iso[..4]).join(&iso[5..7]).join(&iso[8..10]));
            }
        }
        Some(Self{probe,root,days,seen:Default::default()})
    }
    fn directory(path:&Path)->bool{
        path.ancestors().take(5).all(|p|files::plain(p).is_some_and(|m|m.is_dir()))
    }
    pub fn check(&mut self)->Option<Source>{
        if self.probe["agent"]=="agy"{return agy::check(&self.root,&self.probe)}
        let mut hit=None;
        let mut touched=0;
        for dir in self.days.iter().filter(|p|Self::directory(p)){
            for e in fs::read_dir(dir).ok()?{
                let e=e.ok()?;
                let path=e.path();
                let Some(stem)=path.file_stem().and_then(|n|n.to_str()).filter(|n|n.starts_with("rollout-"))else{continue};
                let Some(id)=stem.get(stem.len().saturating_sub(36)..).filter(|s|files::valid(s))else{continue};
                if path.extension()!=Some("jsonl".as_ref()){continue}
                let Ok(meta)=e.metadata()else{continue};
                let mtime=meta.modified().ok()?;
                if mtime.duration_since(UNIX_EPOCH).ok()?.as_millis()<self.probe["at"].as_u64()?.saturating_sub(1000) as u128{continue}
                let stamp=(meta.len(),mtime);
                if self.seen.get(&path)==Some(&stamp){continue}
                touched+=1;
                if touched>32{return None}
                let src=Source{id:id.into(),agent:"codex",path,root:self.root.clone(),mtime};
                if verify::matches(&src,&self.probe){
                    if hit.is_some(){return None}
                    hit=Some(src)
                }else if self.seen.len()<64{self.seen.insert(src.path,stamp);}
            }
        }
        let src=hit?;
        let policy=policy::read()?;
        (!policy.hidden.contains(&src.id)&&!policy.owners.contains_key(&src.id)&&
            !policy::archived()?.contains(&src.id)).then_some(src)
    }
}
