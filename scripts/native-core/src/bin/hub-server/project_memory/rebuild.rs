use super::*;
use std::{collections::HashMap,sync::Mutex};
mod scan;
static JOBS:LazyLock<Mutex<HashMap<String,(i64,V)>>>=LazyLock::new(Default::default);
fn update(job:&str,f:impl FnOnce(&mut V))->Output{
    let mut tasks=JOBS.lock().map_err(|_|BAD)?;
    let (at,row)=tasks.get_mut(job).ok_or("작업 기록을 찾을 수 없습니다. 다시 시작하면 기존 항목은 건너뜁니다.")?;
    f(row);
    *at=crate::usage::millis();
    Ok(row.clone())
}
pub(super) fn start(h:Hub,b:V)->Output{
    if let Some(job)=b["job"].as_str(){
        return update(job,|j|{
            if b["cancel"]==true&&j["running"]==true{j["cancelled"]=json!(true)}
        })
    }
    let Some(work_guard)=crate::activity::begin(&h,"위키 학습")else{return Err(BAD.into())};
    let job=uuid()?;
    let mut tasks=JOBS.lock().map_err(|_|BAD)?;
    let now=crate::usage::millis();
    tasks.retain(|_,(at,t)|t["running"]==true||now-*at<600000);
    if tasks.values().any(|(_,t)|t["running"]==true){
        return Err("기존 작업을 정리 중입니다. 완료 후 다시 시도하세요.".into())
    }
    let state=json!({"job":job,"running":true,"saved":0,"duplicate":0,"sessions":0});
    tasks.insert(job.clone(),(now,state.clone()));
    drop(tasks);
    tokio::spawn(async move{
        let _lease=work_guard;
        let id=job.clone();
        let result=tokio::task::spawn_blocking(move||scan::run(&h,&b,&id)).await;
        let _=update(&job,|j|{
            j["running"]=json!(false);
            match result{
                Ok(Ok(()))=>{},
                Ok(Err(msg))=>j["error"]=json!(msg),
                Err(_)=>j["error"]=json!(BAD)
            }
        });
    });
    Ok(state)
}
