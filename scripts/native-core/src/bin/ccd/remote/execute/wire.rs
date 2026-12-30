use super::*;
pub(super) async fn run(c:&Client,a:&Args,t:&V)->Result<()>{
    let id=text(&t["id"]);
    let mut b=json!({"id":id,"grantKey":t["grantKey"],"command":a.words[2..],"cwd":env::current_dir().map_err(|_|"현재 폴더를 확인하세요.")?,
        "temporary":a.has("temporary-sync"),"fresh":a.has("sync-clean")});
    if a.has("sync"){b["sync"]=std::path::absolute(a.need("sync")?).map_err(|_|"업로드 폴더를 확인하세요.")?.to_string_lossy().as_ref().into()}
    if a.has("stage"){
        let paths=a.need("stage")?.split(',').map(|p|std::path::absolute(p.trim()).map_err(|_|"전송 경로를 확인하세요."))
            .collect::<std::result::Result<Vec<_>,_>>()?;
        b["stage"]=json!(paths);
    }
    for k in ["remote-dir","env","fetch","sync-exclude"]{
        if a.has(k){b[k]=a.need(k)?.into()}
    }
    let r=c.post("/api/gpu/execute",b).await.map_err(|e|format!("{id} · {e} · 예약 상태 확인 필요"))?;
    if r["id"]!=id{return Err("원격 작업 ID가 변경되었습니다.".into())}
    let mut offset=0;
    loop{
        let data=c.post("/api/gpu/follow",json!({"id":id,"offset":offset,"grantKey":t["grantKey"]})).await?;
        if let Some(s)=data["output"].as_str(){print!("{s}")}
        offset=data["offset"].as_u64().ok_or("로그 위치를 확인하지 못했습니다.")?;
        if let Some(code)=data["exitCode"].as_i64(){
            if code!=0{return Err(format!("원격 작업 종료 코드 {code}"))}
            if data["fetchStatus"]=="failed"{return Err(format!("결과 회수 실패. ccd gpu fetch {id}"))}
            return Ok(())
        }
        if data["more"]==true{continue}
        tokio::time::sleep(Duration::from_secs(3)).await
    }
}
