use super::*;
pub(super) async fn request(c:&Client,a:&Args,run:bool)->Result<()>{
    let mut body=json!({"gpu":a.or("gpu","any"),"label":a.get("label"),"termId":c.term,
        "exclusive":a.has("exclusive"),"heartbeat":run});
    for k in ["mem","ram","est"]{
        if a.has(k){body[k]=a.need(k)?.into()}
    }
    let permit=unique()?;
    if run{
        body["grantKey"]=permit.clone().into();
        execute::validate(a,&mut body)?;
        body["holderPid"]=std::process::id().into()
    }
    let mut v=c.post("/api/gpu/request",body).await?;
    let id=text(&v["id"]).to_string();
    if id.is_empty(){return Err("GPU 예약 ID를 확인하세요.".into())}
    if v["status"]=="waiting"&&(a.has("wait")||run){v=wait(c,a,&id).await?}
    if run{
        if v["status"]!="granted"||v["id"]!=id{return Err("GPU 예약 상태가 변경되었습니다.".into())}
        v["grantKey"]=permit.into();
        return execute::start(c,a,&v).await
    }
    output(a,&v,&format!("{id} · {} · {}",text(&v["status"]),text(&v["gpu"])));
    Ok(())
}
pub(super) async fn wait(c:&Client,a:&Args,id:&str)->Result<V>{
    let limit=if a.has("timeout"){a.number("timeout")?}else{86400};
    let until=std::time::Instant::now();
    let mut last=None;
    loop{
        let v=c.get(&format!("/api/gpu/ticket?id={}",encode(id))).await?;
        if v["id"]!=id{return Err("GPU 예약 ID가 변경되었습니다.".into())}
        match text(&v["status"]){
            "granted"=>return Ok(v),
            "waiting"=>{},
            status=>return Err(format!("{id} · GPU 예약 종료 ({status})"))
        }
        if last.as_ref()!=Some(&v["position"]){
            eprintln!("[gpu] {id} · 대기 순서 {}",v["position"]);
            last=Some(v["position"].clone())
        }
        if until.elapsed().as_secs()>=limit{return Err(format!("{id} 대기 시간 초과. 상태 확인 후 ccd gpu release {id}"))}
        tokio::time::sleep(Duration::from_secs(3)).await
    }
}
