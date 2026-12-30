use super::*;
pub(super) async fn show(c:&Client,a:&Args)->Result<()>{
    let plan=a.pos(1)=="plan";
    let path=if plan{
        let mut q=vec![];
        for k in ["mem","ram","est","gpu"]{
            if a.has(k){q.push(format!("{k}={}",encode(a.need(k)?)))}
        }
        if a.has("exclusive"){q.push("exclusive=1".into())}
        format!("/api/gpu/plan?{}",q.join("&"))
    }else{String::from("/api/gpu")};
    let v=c.get(&path).await?;
    if a.has("json"){print(&v);return Ok(())}
    if v["readOnly"]==true{println!("조회 전용 허브")}
    for g in list(&v["gpus"]){
        let key=text(&g["key"]);
        let name=text(&g["name"]);
        let total=&g["totalMB"];
        if !plan{
            println!("{key}  {name}  {}/{} MiB · GPU {}%{}",g["usedMB"],total,g["util"],
                if g["enabled"]==false{" · 배정 중지"}else{""});
            continue
        }
        let clock=|k:&str|g[k].as_i64().and_then(chrono::DateTime::from_timestamp_millis)
            .map(|t|t.format("%H:%M UTC").to_string()).unwrap_or_else(||"미정".into());
        println!("{} · {name} · {} MiB · 대기 {} · 시작 {} · 완료 {} {}",text(&g["how"]),total,
            g["ahead"],clock("start"),clock("end"),text(&g["why"]))
    }
    for k in ["active","waiting"]{
        for t in list(&v[k]){
            println!("{}  {}  {}  {} MiB  {}",text(&t["id"]),text(&t["status"]),text(&t["gpu"]),t["memMB"],text(&t["label"]))
        }
    }
    if list(&v["gpus"]).is_empty(){println!("조회된 GPU가 없습니다.")}
    Ok(())
}
