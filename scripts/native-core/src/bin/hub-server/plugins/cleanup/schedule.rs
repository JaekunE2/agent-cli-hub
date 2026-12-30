use super::*;
use chrono::Datelike;

pub(in crate::plugins) fn start(h:&Hub){
    if !crate::instance::enabled(h.port,"CCD_WATCHDOG"){return}
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        loop{
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(Duration::from_secs(60))=>{let _=task(tick).await;}
            }
        }
    });
}

fn tick()->Result<()>{
    let _guard=BUSY.try_lock().map_err(|_|CONFLICT)?;
    let c=options::settings()?;
    let mut s=load()?;
    approval::external(&c,&mut s)?;
    let stamp=crate::local_time::now().ok_or(IO)?;
    let day=stamp.date().to_string();
    let due=|at:&V|options::time(at).is_ok_and(|t|stamp.time()>=t);
    let sc=&c["schedule"];
    let wd=stamp.weekday().num_days_from_sunday() as u64;
    if sc.is_object()&&sc["weekday"]==wd&&due(&sc["at"])&&s["lastScheduled"]!=day{
        s["lastScheduled"]=json!(day);
        save(&s)?;
        if let Err(e)=scan::run(&c,&mut s){note(&mut s,e.1.into())?}
    }
    if !archive::enabled(&c){return Ok(())}
    let a=&c["nasArchive"];
    let steady=a["steady"]==true;
    if steady{
        let now=crate::usage::millis();
        let interval=a["every_min"].as_i64().unwrap_or(30).clamp(10,1440)*60000;
        if now.saturating_sub(s["archiveSteadyAt"].as_i64().unwrap_or(0))<interval{return Ok(())}
        s["archiveSteadyAt"]=json!(now);
    }else{
        if !due(&a["at"])||s["archiveDay"]==day{return Ok(())}
        s["archiveDay"]=json!(day);
    }
    save(&s)?;
    let dry=a["auto"]!=true;
    if dry&&rows(&s["pending"]).iter().any(|p|p["kind"]=="nas-archive"){return Ok(())}
    let run=archive::run(&c,&mut s,dry,if steady{"steady"}else{"schedule"})?;
    if dry&&!rows(&run["units"]).is_empty(){
        let brief=format!("{}개 폴더 · {}바이트",rows(&run["units"]).len(),run["plan_bytes"]);
        approval::ask(&mut s,&c,"nas-archive",format!("{brief}를 NAS에 옮기고 검증한 원본을 삭제할까요?"),
            json!({"units":run["units"],"bytes":run["plan_bytes"],"reportMd":run["reportMd"],"brief":brief}))?;
    }
    Ok(())
}
