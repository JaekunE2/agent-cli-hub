use super::*;
// No answer data in a project, durable receipt, or public view.
struct Held{key:String,scope:String,request:V}
static WAITING:LazyLock<Mutex<HashMap<String,Held>>>=LazyLock::new(Default::default);

pub(in crate::structured) fn display(doc:&V,v:&mut V){
    if !doc["projectReceipt"].is_string(){return}
    let Ok(map)=WAITING.lock()else{return};
    let Some(item)=map.get(text(&doc["id"]))else{return};
    if item.request["action"]=="answer"&&v["prompt"]["id"]!=item.request["promptId"]{return}
    v["prompt"]=json!({"id":item.key,"queued":true,"title":"답장 접수 · 빈자리 대기",
        "buttons":[{"label":"답장 취소","value":"cancel"}]});
}
pub(super) fn hold(id:&str,b:&V,scope:String)->Result<bool>{
    let mut map=WAITING.lock().map_err(|_|IO)?;
    if let Some(prev)=map.get(id){
        if prev.key!=b["deliveryId"]||prev.scope!=scope||prev.request!=b["direct"]{return Err(CONFLICT)}
        return Ok(false)
    }
    if map.len()>=128{return Err(IO)}
    let key=text(&b["deliveryId"]).to_owned();
    map.insert(id.to_owned(),Held{key,scope,request:b["direct"].clone()});
    Ok(true)
}
pub(super) fn take(id:&str,b:&V,scope:&str)->Result<Option<V>>{
    let mut map=WAITING.lock().map_err(|_|IO)?;
    let Some(value)=map.get(id)else{
        return if b["mode"]=="release"{Ok(None)}else{Err(CONFLICT)}
    };
    if value.key!=b["deliveryId"]{return Err(CONFLICT)}
    let item=map.remove(id).ok_or(CONFLICT)?;
    drop(map);
    if item.scope==scope&&b["mode"]=="release"{return Ok(Some(item.request))}
    if item.request["action"]=="answer"{
        if let Some(job)=runtime::active(id)?{job.renew_project_question(&item.request)?}
    }
    Ok(None)
}
pub(crate) fn discard(id:&str){
    if let Ok(mut map)=WAITING.lock(){map.remove(id);}
}

#[test]
fn project_live_slot_dedupes_hides_cancels_and_rechecks_scope(){
    let id="fixture-live";
    let req=json!({"deliveryId":"live-test","mode":"now","direct":{"action":"send","text":"hidden value"}});
    let doc=json!({"id":id,"projectReceipt":"valid"});
    let mut v=json!({});
    assert!(hold(id,&req,"a".into()).unwrap());
    assert!(!hold(id,&req,"a".into()).unwrap());
    display(&doc,&mut v);
    assert_eq!(v["prompt"]["queued"],true);
    assert!(!v.to_string().contains("hidden value"));
    let mut b=req;
    b["mode"]=json!("cancel");
    assert_eq!(take(id,&b,"a").unwrap(),None);
    hold(id,&b,"b".into()).unwrap();
    b["mode"]=json!("release");
    assert_eq!(take(id,&b,"c").unwrap(),None);
    hold(id,&b,"d".into()).unwrap();
    assert_eq!(take(id,&b,"d").unwrap(),Some(b["direct"].clone()));
    assert_eq!(take(id,&b,"d").unwrap(),None);
}
