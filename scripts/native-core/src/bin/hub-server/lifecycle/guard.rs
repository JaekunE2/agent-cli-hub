use super::*;
mod tasks;
mod compute;
#[cfg(windows)] pub(crate) use compute::gpu_usage;
mod session;
pub(super) use session::saved;
fn read(path:String)->Result<V>{
    sessions::disk::File::open(path).and_then(|f|f.read()).map_err(|_|offline())
        .map(|v|v.unwrap_or_default())
}
pub(super) fn check(t:&V,op:&str,port:u16)->Result<()>{
    if matches!(op,"hibernate"|"check"|"dormant"){
        let prefs=read("data/ui-prefs.json".into())?;
        let hours=prefs["dormantHours"].as_u64().filter(|n|(1..=24).contains(n)).unwrap_or(1);
        let at=["startedAt","lastOutputAt","lastInputAt","turnEndedAt","turnStoppedAt"].iter()
            .filter_map(|k|t[*k].as_u64()).max().unwrap_or_default();
        let elapsed=(crate::usage::millis() as u64).saturating_sub(at);
        if at==0||elapsed<hours*3_600_000{return Err(skip("설정한 유휴 시간이 지나지 않았습니다."))}
        if t["agent"].is_string()&&t["status"]!="idle"||t["turnActive"]==true||t["needsInput"]==true||
            t["operator"]==true||t["queuedChatCount"]!=0||t["projectTask"].is_object(){
            return Err(skip("진행 중인 작업이나 대기 입력이 있습니다."))
        }
    }
    if matches!(op,"hibernate"|"check"|"wake"|"switch"){
        saved(t).ok_or_else(||skip("재개할 원본 대화와 작업 폴더를 확인하세요."))?;
    }
    if op=="wake"{return Ok(())}
    let schedules=crate::schedule_read::load().ok_or_else(offline)?;
    if tasks::scheduled(&schedules,t){return Err(skip("예약 작업이 연결되어 있습니다."))}
    let path=crate::remote::gpu_queue(port);
    let gpu=read(path)?;
    if !gpu.is_null()&&tasks::gpu(&gpu,t){return Err(skip("GPU 작업 또는 대기열을 확인하세요."))}
    if matches!(op,"hibernate"|"check"|"dormant"|"switch"|"agy-close"){compute::guard(t,&gpu)?}
    Ok(())
}
