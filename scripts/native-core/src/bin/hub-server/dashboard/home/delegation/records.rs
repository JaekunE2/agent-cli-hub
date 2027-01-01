use super::*;
struct Item{row:V,cancel:watch::Sender<bool>}
static ITEMS:Mutex<Vec<Item>>=Mutex::new(Vec::new());
fn busy(row:&V)->bool{matches!(text(&row["status"]),"waiting-turn"|"running")}
fn prune(items:&mut Vec<Item>){
    let cutoff=now().saturating_sub(1_800_000);
    items.retain(|v|busy(&v.row)||v.row["updatedAt"].as_u64().unwrap_or(0)>=cutoff);
}
pub fn list()->Result<V>{
    let mut items=ITEMS.lock().map_err(|_|IO)?;
    prune(&mut items);
    Ok(V::Array(items.iter().rev().take(20).map(|i|i.row.clone()).collect()))
}
fn emit(h:&Hub,row:&V){
    let mut view=json!({});
    for key in ["id","kind","agent","status","termId","expectedStartedAt","sessionId","createdAt","updatedAt","counts"]{
        view[key]=row[key].clone();
    }
    crate::events::publish(&h.bus,"delegation",&json!({"type":"pipeline","pipeline":view}));
}
pub fn insert(h:&Hub,row:V)->Result<watch::Receiver<bool>>{
    let mut items=ITEMS.lock().map_err(|_|IO)?;
    prune(&mut items);
    let active=items.iter().filter(|v|busy(&v.row));
    if active.clone().count()>=4 || active.clone().any(|v|
        row["termId"]!=""&&row["termId"]==v.row["termId"]||
        row["sessionId"]!=""&&row["sessionId"]==v.row["sessionId"]){return Err(CONFLICT)}
    if items.len()>=20{
        if let Some(i)=items.iter().position(|v|!busy(&v.row)){items.remove(i);}
    }
    let (cancel,watch)=watch::channel(false);
    emit(h,&row);
    items.push(Item{row,cancel});
    Ok(watch)
}
pub fn set(h:&Hub,id:&str,patch:V)->Result<()>{
    let mut items=ITEMS.lock().map_err(|_|IO)?;
    let item=items.iter_mut().find(|v|v.row["id"]==id).ok_or(StatusCode::NOT_FOUND)?;
    if !busy(&item.row){
        return if patch["status"]=="cancelled"&&item.row["status"]=="cancelled"{Ok(())}else{Err(CONFLICT)}
    }
    if patch["status"]=="cancelled"{item.cancel.send_replace(true);}
    if patch.get("children").is_none(){
        if let Some(children)=item.row["children"].as_array_mut(){
            for child in children{child["status"]=patch["status"].clone()}
        }
    }
    item.row.as_object_mut().ok_or(IO)?.extend(patch.as_object().ok_or(IO)?.clone());
    item.row["updatedAt"]=json!(now());
    emit(h,&item.row);
    Ok(())
}
