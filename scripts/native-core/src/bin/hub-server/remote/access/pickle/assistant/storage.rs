use super::*;
type Slot=Mutex<Option<Inbox>>;
static BIRD:Slot=Mutex::new(None);
static GROK:Slot=Mutex::new(None);
const BIRD_FILE:&str="assistant-bird.key.pending";
pub(super) fn key(name:&str)->String{format!("assistant-{name}.key")}
pub(super) fn open<T>(name:&str,op:impl FnOnce(&mut Inbox)->Result<T>)->Result<T>{
    let slot=match name{"bird"=>&BIRD,"grok"=>&GROK,_=>return Err(ABSENT)};
    let mut state=slot.lock().map_err(|_|IO)?;
    let path=key(name);
    let file_key=file(&path)?;
    let path=root_path()?.join(path);
    let key=if crate::settings::check(&path,false).map_err(|_|IO)?{
        let v=fs::read_to_string(&path).map_err(|_|IO)?;
        if v.len()!=64||!v.bytes().all(|b|b.is_ascii_hexdigit()){return Err(IO)}
        v
    }else{String::new()};
    let bird=name=="bird";
    let f=file(BIRD_FILE)?;
    if state.as_ref().is_none_or(|v|v.key!=key){
        let item=if bird&&!key.is_empty(){f.read()?.unwrap_or(V::Null)}else{V::Null};
        *state=Some(Inbox{bird,key,item,seen:0})
    }
    let a=state.as_mut().ok_or(IO)?;
    let prev=a.item.clone();
    let old_key=a.key.clone();
    if a.item["until"].as_u64().unwrap_or(0)<=now(){a.item=V::Null}
    let out=op(a);
    if bird&&a.item!=prev{
        let save=if a.item.is_null(){f.remove()}else{f.save(&a.item)};
        if let Err(e)=save{a.item=prev;return Err(e)}
    }
    if old_key!=a.key{
        if a.key.is_empty(){file_key.remove()?;}
        else{
            if !old_key.is_empty(){return Err(COLLISION)}
            let mut tmp=tempfile::NamedTempFile::new_in(root_path()?).map_err(|_|IO)?;
            tmp.write_all(a.key.as_bytes()).and_then(|_|tmp.as_file().sync_all()).map_err(|_|IO)?;
            tmp.persist_noclobber(path).map_err(|_|IO)?;
        }
    }
    out
}
