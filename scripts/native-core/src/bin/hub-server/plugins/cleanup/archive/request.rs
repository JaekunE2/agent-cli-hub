use super::*;

pub(in crate::plugins::cleanup) async fn status(State(h):State<Hub>,headers:HeaderMap)->Reply{
    if h.port!=7777||!crate::sessions::local(&headers){return reply(Err(DENIED))}
    reply(task(||{
        let c=options::settings()?;
        if !enabled(&c){return Ok(json!({"configured":false}))}
        let a=&c["nasArchive"];
        let busy=BUSY.try_lock().is_err();
        let detail=if busy{json!({})}else{worker::call(&c,true,&["status"])?};
        Ok(json!({"configured":true,"last":load()?["archive"],"status":detail,
            "busy":busy,"at":a["at"],"auto":a["auto"]==true,"steady":a["steady"]==true,
            "everyMin":a["every_min"].as_u64().unwrap_or(30),"yieldMb":a["yield_mb_s"].as_u64().unwrap_or(2)}))
    }).await)
}

pub(in crate::plugins::cleanup) fn restore(c:&V,s:&mut V,b:&V)->Result<V>{
    let path=files::absolute(text(&b["folder"])).map_err(|_|BAD)?;
    if path.parent().is_none(){return Err(BAD)}
    let result=worker::call(c,true,&["restore",path.to_str().ok_or(BAD)?])?;
    note(s,format!("NAS에서 {}개 파일을 복구했습니다.",result["restored"]))?;
    Ok(result)
}
