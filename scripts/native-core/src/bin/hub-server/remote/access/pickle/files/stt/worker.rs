use super::*;
use tokio::sync::Notify;
static QUEUE:Notify=Notify::const_new();
pub(in crate::remote::access::pickle::files) fn wake(){QUEUE.notify_one()}
pub(in crate::remote::access::pickle) fn start(h:&Hub){pump::start(h,&QUEUE,30,process)}
fn process(hub:&Hub)->Result<bool>{
    let mut unfinished=false;
    let db=filelist()?;
    for f in rows(&db["items"]).iter().filter(|v|v["kind"]=="audio"){
        if *hub.stop.borrow(){break}
        let p=&f["transcript"];
        if p["status"]=="running"{
            let fallback=root()?.join("stt").join(text(&f["id"])).join("out");
            let name=Path::new(text(&f["path"])).file_name().and_then(|s|s.to_str()).ok_or(INVALID)?;
            let output=fallback.join(format!("{name}.txt"));
            if done(f,&output).is_ok(){
                crate::events::publish(&hub.bus,"pickle",&json!({"file":f["id"],"transcribed":true}));
                continue
            }
            let expired=chrono::DateTime::parse_from_rfc3339(text(&p["at"]))
                .is_ok_and(|ts|chrono::Utc::now().timestamp_millis().saturating_sub(ts.timestamp_millis())>86400000);
            if expired{set(f,json!({"status":"failed","at":iso(),"error":"대기열에서 변환 결과를 확인하지 못했습니다."}))?}
            else{unfinished=true}
            continue
        }
        if p["status"]!="queued"{continue}
        let cfg=settings::load()?;
        let result=run::process(hub,f,&cfg);
        if result.is_err(){
            set(f,json!({"status":"failed","at":iso(),"error":"GPU 대기열, 실행 환경 및 음성 모델을 확인하세요."}))?;
        }
        crate::events::publish(&hub.bus,"pickle",&json!({"file":f["id"],"transcribed":result.is_ok()&&mode(&cfg)!="off"}));
    }
    Ok(unfinished)
}
