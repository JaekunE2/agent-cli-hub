use super::*;
mod display;
mod submit;
mod local;
mod execute;
mod storage;
mod pickle;
mod dot;
pub(super) use dot::dot;
pub(super) use pickle::pickle;
pub(crate) use storage::storage;
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let action=a.pos(1);
    if matches!(action,""|"ls"|"plan"){return display::show(c,a).await}
    let id=a.pos(2);
    if matches!(action,"request"|"run"){return submit::request(c,a,action=="run").await}
    if id.is_empty(){return Err("GPU 장치 또는 예약 ID를 지정하세요.".into())}
    let v=match action{
        "release"|"cancel"=>c.post("/api/gpu/release",json!({"id":id,"byUser":true})).await?,
        "priority"=>c.post("/api/gpu/priority",json!({"id":id})).await?,
        "fetch"=>c.post("/api/gpu/fetch",json!({"id":id})).await?,
        "on"|"off"=>c.post("/api/gpu/toggle",json!({"key":id,"enabled":action=="on"})).await?,
        "wait"=>submit::wait(c,a,id).await?,
        "est"=>{
            let value=a.pos(3);
            if value.is_empty(){return Err("ccd gpu est <ID> <90m|1h30m|HH:MM>".into())}
            let k=if value.contains(':'){"until"}else{"est"};
            c.post("/api/gpu/est",json!({"id":id,(k):value})).await?
        }
        _=>return Err("ccd gpu ls|plan|run|request|wait|release|est|on|off|priority|fetch".into())
    };
    output(a,&v,&format!("{id} · {action} · {}",match action{
        "est"=>format!("예상 {}분",v["estMin"]),
        "wait"=>format!("{} · CUDA_VISIBLE_DEVICES={}",text(&v["gpu"]),v["gpuIndex"]),
        "on"|"off"=>format!("배정 {}",if action=="on"{"허용"}else{"중지"}),
        "fetch" if v["complete"]==true=>"결과 회수 완료".into(),
        "fetch"=>"결과 회수 요청됨".into(),
        _=>text(&v["status"]).into()
    }));
    Ok(())
}
