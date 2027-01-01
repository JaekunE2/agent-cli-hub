use super::*;
use crate::browser::Browser;
use std::{sync::Arc,time::{Instant,Duration}};
use tokio::time::{sleep,timeout};
mod action;
mod verify;
mod style;
mod movie;
pub(super) use movie::encoder;
pub(super) struct Player{
    pub browser:Browser,pub worker:Option<node_app::NodeWorker>,pub entry:String,pub width:u32,pub height:u32,
    movie:movie::Capture,pub dir:PathBuf,draft:style::Draft,served:Arc<std::sync::Mutex<std::collections::BTreeMap<String,[u8;32]>>>,
    pub session:Option<(String,String)>,
    pub actions:Vec<V>,pub selected:Vec<String>,pub key:String,pub binding:V,
}
pub(super) fn recipe(b:&V)->Result<V>{
    let actions=b["actions"].as_array().ok_or(BAD)?;
    let expected=text(&b["expected"]).trim();
    if actions.len()>30||expected.is_empty()||expected.encode_utf16().count()>200{return Err(BAD)}
    let mut clean=vec![];
    for a in actions{
        let selector=text(&a["selector"]).trim();
        if selector.is_empty()||selector.encode_utf16().count()>300||!matches!(text(&a["type"]),"click"|"fill"){return Err(BAD)}
        let mut step=json!({"type":a["type"],"selector":selector});
        if a["type"]=="fill"{
            if a["text"].as_str().is_none_or(|x|x.encode_utf16().count()>500){return Err(BAD)}
            step["text"]=a["text"].clone()
        }
        clean.push(step)
    }
    Ok(json!({"expected":expected,"actions":clean,"entry":b["entry"]}))
}
impl Player{
    pub async fn open(scope:scope::Scope,b:&V)->Result<Self>{
        let dir=scope.dir;
        if b["dynamic"]==true{
            let entry=b["entry"].as_str().ok_or(BAD)?;
            node_app::validate_entry(entry)?;
            let binding=site::binding(&dir)?;
            let root=dir.clone();
            let entry_owned=entry.to_owned();
            let worker=tokio::task::spawn_blocking(move||node_app::NodeWorker::start(&root,&entry_owned)).await.map_err(|_|IO)??;
            let browser=match Browser::open_dynamic(&worker.origin,&worker.secret).await{
                Ok(br)=>br,
                Err(_)=>{drop(worker);return Err(IO)}
            };
            return Ok(Self{browser,worker:Some(worker),movie:None,dir,served:Default::default(),draft:Default::default(),
                entry:entry.into(),width:1280,height:800,actions:vec![],selected:vec![],key:scope.keys[0].clone(),binding,session:scope.session});
        }
        let entry=match b["entry"].as_str(){
            Some("")=>"index.html",Some(entry)=>entry,None if b["entry"].is_null()=>"index.html",_=>return Err(BAD)
        };
        if !entry.to_lowercase().ends_with(".html")||entry.len()>1024{return Err(BAD)}
        let binding=site::binding(&dir)?;
        if site::asset(&dir,entry).is_none(){return Err(MISSING)}
        let stamp=binding.clone();
        let served=Arc::new(std::sync::Mutex::new(std::collections::BTreeMap::new()));
        let seen=served.clone();
        let root=dir.clone();
        let assets=Arc::new(move|name:&str|{
            if site::binding(&dir).ok()?!=stamp{return None}
            let path=percent_encoding::percent_decode_str(name).decode_utf8().ok()?;
            let file=site::asset(&dir,&path)?;
            if path.ends_with(".css")&&file.1.len()<=2<<20||path.ends_with(".html"){
                let mut versions=seen.lock().ok()?;
                if versions.len()<65{versions.insert(path.into_owned(),style::digest(&file.1));}
            }
            Some(file)
        });
        let browser=Browser::isolated(assets).await.map_err(|_|IO)?;
        Ok(Self{browser,worker:None,movie:None,dir:root,served,draft:Default::default(),entry:entry.into(),width:1280,height:800,actions:vec![],
            selected:vec![],key:scope.keys[0].clone(),binding,session:scope.session})
    }
    pub async fn restart_worker(&mut self)->Result<()>{
        let Some(mut worker)=self.worker.take() else{return Ok(())};
        let (worker,res)=tokio::task::spawn_blocking(move||{let r=worker.restart();(worker,r)}).await.map_err(|_|IO)?;
        if let Err(e)=res{self.worker=Some(worker);return Err(e)}
        if self.browser.retarget(&worker.origin,&worker.secret).is_err(){self.worker=Some(worker);return Err(IO)}
        self.worker=Some(worker);
        Ok(())
    }
    pub async fn close(self){
        let Self{browser,worker,..}=self;
        browser.close().await;
        drop(worker);
    }
}
