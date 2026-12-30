use super::*;

fn matches(row:&V,prior:&V,key:&str)->bool{
    row["id"]==prior["id"]&&row["generation"].is_u64()&&row["startedAt"].is_u64()&&
        row["generation"].as_u64()>prior["generation"].as_u64()&&
        row["startedAt"].as_u64()>prior["startedAt"].as_u64()&&
        (row["wakeId"].is_null()||row["wakeId"]==key)
}
// A missing HTTP response must not cause another spawn. Only inspect the original terminal.
pub(super) async fn send(h:&Hub,prior:&V,mut launch:V,switch:bool)->Result<V>{
    let key=crate::schedule_write::new_uuid().map_err(|_|offline())?;
    launch["wakeId"]=json!(key);
    let id=text(&prior["id"]);
    match host::call(h,id,"wake",prior,&launch,switch).await{
        Ok(row) if matches(&row,prior,&key)=>return Ok(row),
        Err(e) if e.0!=Code::SERVICE_UNAVAILABLE=>return Err(e),
        _=>{}
    }
    for delay in [0,150,450]{
        tokio::time::sleep(tokio::time::Duration::from_millis(delay)).await;
        if let Ok(row)=host::inspect(h,id).await{
            if row["hostStarted"]!=prior["hostStarted"]||row["sessionId"]!=prior["sessionId"]{
                return Err(offline())
            }
            if matches(&row,prior,&key)&&row["wakeId"]==key&&row["exited"].is_null(){return Ok(row)}
        }
    }
    Err(offline())
}

#[test]
fn rejects_old_or_unrelated_start(){
    let old=json!({"id":"14","generation":6,"startedAt":90});
    let new=json!({"id":"14","generation":7,"startedAt":91,"wakeId":"a"});
    assert!(matches(&new,&old,"a"));
    assert!(!matches(&new,&old,"b"));
    for field in ["generation","startedAt","id"]{
        let mut bad=new.clone();
        bad[field]=if field=="id"{json!("15")}else{old[field].clone()};
        assert!(!matches(&bad,&old,"a"));
    }
}
