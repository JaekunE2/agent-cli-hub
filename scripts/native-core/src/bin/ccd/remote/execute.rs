use super::*;
mod wire;
pub(super) fn validate(a:&Args,body:&mut V)->Result<()>{
    if a.separator!=Some(2)||a.pos(2).is_empty(){return Err("ccd gpu run --mem 8G -- 프로그램 [인수]".into())}
    if !a.has("exclusive")&&!a.has("mem"){return Err("--mem 또는 --exclusive가 필요합니다.".into())}
    if a.has("sync-clean")&&(a.get("sync").is_empty()||a.has("temporary-sync")||a.has("remote-dir")){
        return Err("--sync-clean은 기본 작업 폴더와 --sync만 함께 사용할 수 있습니다.".into())
    }
    let gpu=a.or("gpu","any");
    let bin=a.pos(2).rsplit(['/', '\\']).next().unwrap_or("").to_ascii_lowercase();
    let windows=matches!(bin.as_str(),"cmd"|"powershell"|"wsl"|"pwsh")||
        [".cmd",".bat",".ps1",".exe"].iter().any(|s|bin.ends_with(s))&&!matches!(bin.as_str(),"python.exe"|"python3.exe");
    let local=matches!(gpu,"any"|"local")||gpu.starts_with("local:")||gpu.parse::<u32>().is_ok();
    if !local&&windows{
        if gpu!="auto"{return Err("Windows 프로그램은 로컬 GPU에서 실행하세요.".into())}
        body["gpu"]="any".into()
    }
    if body["gpu"]=="auto"{a.need("sync")?;}
    if a.get("label").is_empty(){body["label"]=bin.into()}
    body["passwordSsh"]=env::var("CCD_BASE").unwrap_or_default().is_empty().into();
    let llm=regex::Regex::new(r"(?i)llama[-_.]?(server|cpp)|--backend[\s=]+(llamacpp|vllm|hf|transformers)\b|\bvllm\b|ollama\s+(serve|run)|text-generation-launcher|sglang").unwrap();
    body["localLlm"]=(llm.is_match(&a.words[2..].join(" "))&&env::var("CCD_ALLOW_LOCAL_LLM").as_deref()!=Ok("1")).into();
    Ok(())
}
pub(super) async fn start(c:&Client,a:&Args,t:&V)->Result<()>{
    let id=text(&t["id"]);
    let Some(i)=t["gpuIndex"].as_u64()else{return Err("GPU 번호를 확인할 수 없습니다.".into())};
    if t["gpu"]!=format!("local:{i}"){return wire::run(c,a,t).await}
    let r=c.post("/api/gpu/heartbeat",json!({"id":id})).await?;
    if r["status"]!="granted"{return Err("실행 직전에 GPU 예약이 해제되었습니다.".into())}
    let result=local::run(c,a,t).await;
    let code=result.as_ref().copied().unwrap_or(1);
    c.post("/api/gpu/release",json!({"id":id,"exitCode":code,"reason":format!("작업 종료 (exit {code})")})).await?;
    if result?!=0{return Err(format!("GPU 작업 종료 코드 {code}"))}
    Ok(())
}
