use super::*;
mod edit;
static MUTATION:Mutex<()>=Mutex::new(());
fn load(path:&Path)->Result<(File,Vec<V>)>{
    let db=File::open(path)?;
    let mut list=match db.read()?{None=>vec![],Some(V::Array(v))=>v,_=>return Err(INVALID)};
    let mut ids=std::collections::HashSet::new();
    for row in &mut list{
        let id=text(&row["id"]);
        if !profile::valid(id) || !ids.insert(id.to_ascii_lowercase()){return Err(INVALID)}
        if !row["vmId"].is_null(){
            let vm=text(&row["vmId"]).to_ascii_lowercase();
            if !profile::valid(&vm) || !ids.insert(vm.clone()){return Err(INVALID)}
            row["vmId"]=json!(vm);
        }
    }
    Ok((db,list))
}
fn snapshot(rt:&impl Runtime,list:&[V],max:u64)->V{
    let available=rt.available();
    let active=if available{rt.list().ok()}else{None};
    let busy=MUTATION.try_lock().is_err();
    let profiles=list.iter().map(|p|{
        let id=text(&p["vmId"]);
        let status=if busy{"busy"}else if id.is_empty(){"stopped"}
            else if let Some(r)=&active{if r.iter().any(|s|s==id){"running"}else{"stopped"}}
            else{"unknown"};
        let mut out=json!({"id":p["id"],"name":p["name"],"memoryMb":p["memoryMb"],"status":status});
        if p["folder"].is_string(){out["folder"]=p["folder"].clone()}
        out
    }).collect::<Vec<_>>();
    json!({"available":available,"profiles":profiles,"minMemoryMb":profile::MIN,"maxMemoryMb":max,
        "runningWindow":active.as_ref().is_some_and(|a|a.len()==1),
        "hostBusy":if busy{Some(true)}else{active.map(|a|!a.is_empty())}})
}

pub fn run(path:&Path,rt:&impl Runtime,chat:&V,b:Option<&V>,max:u64)->Result<V>{
    if let Some(v)=b{
        let _guard=MUTATION.try_lock().map_err(|_|BUSY)?;
        let (db,list)=load(path)?;
        if let Some(reply)=edit::apply(rt,db,list,chat,v,max)?{return Ok(reply)}
    }
    Ok(snapshot(rt,&load(path)?.1,max))
}
pub fn active(rt:&impl Runtime)->Result<String>{
    let sessions=rt.list()?;
    let [id]=sessions.as_slice() else{return Err(BUSY)};
    if !load(Path::new(DB))?.1.iter().any(|p|p["vmId"]==id.as_str()){return Err(UNMANAGED)}
    Ok(id.clone())
}
