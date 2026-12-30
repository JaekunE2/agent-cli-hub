use super::*;
use std::{sync::LazyLock,time::Instant};
mod parse;
type Cached=(String,Instant,V);
static STORE:LazyLock<Mutex<HashMap<String,Cached>>>=LazyLock::new(Default::default);
static ACCESS:[Mutex<()>;8]=[const{Mutex::new(())};8];
fn version(s:&V)->String{
    crate::schedule::storage::digest(s.to_string().as_bytes())
}
pub(super) fn forget(id:&str){
    if let Ok(mut cache)=STORE.lock(){cache.remove(id);}
}
pub(super) fn latest(s:&V)->V{
    let Ok(cache)=STORE.lock()else{return V::Null};
    cache.get(text(&s["id"])).filter(|(key,_,_)|*key==version(s))
        .map(|(_,_,v)|v.clone()).unwrap_or_default()
}
pub(super) fn path(s:&V)->String{
    let extra=text(&s["remoteExtraPath"]);
    let prefix=if extra.is_empty(){String::new()}else{format!("{}:",extra.split(':').map(ssh::path).collect::<Vec<_>>().join(":"))};
    format!("export PATH={prefix}\"$HOME/.local/hub-bin/node_modules/.bin:$HOME/.local/hub-bin:$HOME/.local/bin:$HOME/.npm-global/bin:$HOME/miniconda3/bin:$HOME/anaconda3/bin:$HOME/.fnm/current/bin:$PATH\"; for d in \"$HOME/.nvm/versions/node/\"*/bin;do if test -d \"$d\";then PATH=\"$d:$PATH\";fi;done;export PATH")
}
pub(super) fn run(id:&str,force:bool)->Result<V>{
    sample(id,if force{0}else{60})
}
pub(super) fn sample(id:&str,max_age:u64)->Result<V>{
    let slot=id.bytes().fold(0usize,|a,b|(a+b as usize)%ACCESS.len());
    let _access=ACCESS[slot].lock().map_err(|_|IO)?;
    let s=servers::find(id)?;
    registry::validate::server(&s)?;
    let stamp=version(&s);
    if max_age>0{
        let cache=STORE.lock().map_err(|_|IO)?;
        if let Some((k,at,data))=cache.get(id){
            if *k==stamp&&at.elapsed().as_secs()<max_age{return Ok(data.clone())}
        }
    }
    let mut query=format!("{}; {}",path(&s),parse::SCRIPT);
    if s["slurm"].is_object(){query.push_str(&slurm::query(&s)?)}
    let data=match ssh::execute(&s,&query,15){
        Ok(out)=>parse::result(&s,&out),
        Err((_,msg))=>{
            let (code,diagnosed)=browse::diagnose_ssh_error(msg);
            json!({"ok":false,"id":id,"name":s["name"],"error":diagnosed,"errorCode":code,"probedAt":crate::usage::millis()})
        }
    };
    if version(&servers::find(id)?)!=stamp{return Err(CHANGED)}
    STORE.lock().map_err(|_|IO)?.insert(id.into(),(stamp,Instant::now(),data.clone()));
    Ok(data)
}
