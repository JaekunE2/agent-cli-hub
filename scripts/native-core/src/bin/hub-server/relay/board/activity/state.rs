use super::*;
fn path(c:&V)->String{
    let scope=adapter::scope(c);
    let key=if scope.is_empty(){String::new()}else{format!("-{}",digest(scope.as_bytes()))};
    format!("data/chbook-activity{key}.json")
}
pub(in crate::relay::board) fn select(cfg:&V){
    let mut c=cfg.clone();
    monitor::select(adapter::apply(&mut c).map(|_|path(&c)));
}
pub(super) async fn load(c:&V)->Result<(File,V),Fail>{
    load_file(path(c)).await
}
pub(super) async fn load_file(file:String)->Result<(File,V),Fail>{
    tokio::task::spawn_blocking(move||{
        let file=File::open(file).map_err(|_|io())?;
        let mut data=file.read().map_err(|_|io())?.unwrap_or_else(||json!({}));
        if !data.is_object(){return Err(io())}
        for k in ["issues","inbox","seen","received","peers"]{
            if data.get(k).is_none(){data[k]=json!([])}
            if !data[k].is_array(){return Err(io())}
        }
        if data.get("options").is_none(){data["options"]=json!({})}
        if !data["options"].is_object(){return Err(io())}
        for k in ["issues","inbox"]{
            for row in data[k].as_array_mut().unwrap(){
                if !row.is_object(){return Err(io())}
                if row["pending"]==true{row["pending"]=json!(false);row["uncertain"]=json!(true)}
                if row["resolved"]==true||row["recoveredAt"].as_u64().unwrap_or(0)>0{row["unread"]=json!(false)}
            }
        }
        Ok((file,data))
    }).await.map_err(|_|io())?
}
pub(super) fn view(mut d:V)->V{
    for r in d["issues"].as_array_mut().unwrap(){r["draft"]=issue::draft(r)}
    d.as_object_mut().unwrap().retain(|k,_|matches!(k.as_str(),"peers"|"inbox"|"issues"|"lastSync"|"options"|"error"));
    d
}
pub(super) async fn save(f:File,d:V)->Reply{
    tokio::task::spawn_blocking(move||{
        f.save(&d).map_err(|(code,msg)|error(code,msg))?;
        Ok(Json(view(d)))
    }).await.map_err(|_|io())?
}
