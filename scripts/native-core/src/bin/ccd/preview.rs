use super::*;
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let key=a.or("session",&c.term);
    let id=key.strip_prefix("t:").unwrap_or(key);
    if id.is_empty()||!id.bytes().all(|b|b.is_ascii_digit()){return Err("ccd preview --session t:ID --file scenario.json".into())}
    let o=c.get("/api/overview").await?;
    let t=list(&o["terms"]).iter().find(|t|t["id"]==id&&t["exited"].is_null()&&t["startedAt"].is_u64())
        .ok_or("실행 중인 Hub 터미널을 지정하세요.")?;
    let mut b=json!({"term":id,"startedAt":t["startedAt"]});
    if a.pos(1)=="history"{
        b["op"]="history".into();
        print(&c.post("/api/preview",b).await?);return Ok(())
    }
    b["dynamic"]=a.has("node-app").into();
    b["record"]=a.has("record").into();
    b["pause"]=a.has("pause").into();
    if a.pos(1)=="replay"{
        if a.pos(2).is_empty(){return Err("기록 ID가 필요합니다.".into())}
        b["op"]="replay".into();b["id"]=json!(a.pos(2));
    }else{
        use std::io::Read;
        let bad="24KB 이하의 시나리오 파일을 지정하세요.";
        let f=std::fs::File::open(a.need("file")?).map_err(|_|bad)?;
        if !f.metadata().is_ok_and(|m|m.is_file()&&m.len()<=24000){return Err(bad.into())}
        let mut raw=String::new();f.take(24001).read_to_string(&mut raw).map_err(|_|bad)?;
        if raw.len()>24000{return Err(bad.into())}
        let s:V=serde_json::from_str(raw.trim_start_matches('\u{feff}')).map_err(|_|"시나리오 JSON 형식을 확인하세요.")?;
        b["op"]="scenario".into();
        for k in ["entry","actions","expected"]{if let Some(v)=s.get(k){b[k]=v.clone()}}
    }
    let r=c.post("/api/preview",b).await?;print(&r);
    if r["passed"]==true{Ok(())}else{Err("검증 결과를 확인하세요.".into())}
}
