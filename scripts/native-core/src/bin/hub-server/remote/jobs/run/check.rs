use super::*;
pub(super) fn capacity(t:&V,all:&[V],cfg:&V)->Result<()>{
    let candidates=all.iter().filter(|g|devices::targets(t,g)).collect::<Vec<_>>();
    if candidates.is_empty(){return Err((Code::CONFLICT,"대상 GPU 정보를 확인할 수 없습니다. 장치와 연결 상태를 확인하세요."))}
    if t["exclusive"]!=true&&!candidates.iter().any(|g|num(&g["totalMB"]).saturating_sub(capacity::base(g,cfg))
        .saturating_sub(opt(cfg,"marginMB",1024))>=num(&t["memMB"])){
        return Err((Code::BAD_REQUEST,"요청한 VRAM이 대상 GPU의 예약 가능 용량보다 큽니다."))
    }
    if num(&t["ramMB"])>0&&candidates.iter().all(|g|{
        if g["node"].is_string(){return false}
        let n=if g["host"]=="local"{sessions::metrics::memory().map_or(0,|(n,_)|n>>20)}else{num(&g["remoteRam"]["totalMB"])};
        n>0&&n.saturating_sub(opt(cfg,"ramMarginMB",4096))<num(&t["ramMB"])
    }){return Err((Code::BAD_REQUEST,"요청한 RAM이 대상 서버의 용량보다 큽니다."))}
    Ok(())
}
