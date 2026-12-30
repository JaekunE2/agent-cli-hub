use super::*;
mod reserve;
mod receipt;
pub(in crate::projects::edit::run) use receipt::lost;
pub(super) fn pending(t:&V)->bool{
    t["stage"]=="review"&&t["reviewStatus"]=="retry-queued"&&t["reviewPaused"]!=true&&t["autoExclude"]!=true
}
pub(super) async fn run(h:Hub,b:V){
    let key=crate::schedule::storage::digest(text(&b["projectId"]).as_bytes());
    let _guard=LOCKS[usize::from_str_radix(&key[..2],16).unwrap()%64].lock().await;
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return};
    let hub=h.clone();
    let Ok(Ok(payload))=spawn_blocking(move||reserve::prepare(&hub,&b,&terms)).await else{return};
    let (_,Json(reply))=crate::projects::details::reply::post(h.clone(),payload.clone()).await;
    let _=spawn_blocking(move||receipt::finish(&h,&payload,text(&reply["state"]))).await;
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn retries_before_new_work(){
        let mut p=json!({"id":"p","autopilot":true,"maxConcurrent":1,"tasks":[
            {"id":"new","stage":"planned","writePaths":["src"]},
            {"id":"retry","stage":"review","reviewStatus":"retry-queued","writePaths":["test"]}]});
        assert_eq!(queue::ready(&p)[0]["taskId"],"retry");
        p["tasks"][1]["reviewPaused"]=json!(true);
        assert_eq!(queue::ready(&p)[0]["taskId"],"new");
        p["tasks"][1]["reviewPaused"]=json!(false);
        p["tasks"][1]["after"]=json!(["new"]);
        assert_eq!(queue::ready(&p)[0]["taskId"],"new");
        p["tasks"][1]["parentId"]=json!("new");
        assert!(queue::ready(&p).is_empty());
    }
}
