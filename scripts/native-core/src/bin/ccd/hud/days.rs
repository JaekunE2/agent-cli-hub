use serde_json::{Value as V,json};
use std::sync::{Arc,atomic::{AtomicI64,Ordering}};

// Use the same Korean day on both clients, even if the phone is abroad.
const DAY:i64=86_400_000;
const KST:i64=9*3_600_000;

pub(super) fn now_ms()->i64{
    chrono::Utc::now().timestamp_millis()
}

pub(super) fn kst_day(ms:i64)->i64{
    (ms+KST).div_euclid(DAY)
}

fn finite_ms(v:&V)->Option<i64>{
    if let Some(n)=v.as_i64(){return Some(n)}
    if let Some(n)=v.as_u64(){return i64::try_from(n).ok()}
    v.as_f64().filter(|f|f.is_finite()&&*f>=i64::MIN as f64&&*f<=i64::MAX as f64).map(|f|f as i64)
}

pub(super) fn daily(work:&V,now:i64)->Option<V>{
    if work["local"]!=true{return None}
    let raw_rows=work["rows"].as_array()?;
    let midnight=kst_day(now)*DAY-KST;
    let rows:Vec<(i64,&V)>=raw_rows.iter()
        .filter_map(|r|finite_ms(&r["at"]).filter(|&at|at<=now).map(|at|(at,r)))
        .collect();
    let oldest=rows.iter().map(|(at,_)|*at).min().unwrap_or(i64::MAX);
    let limited=work["limited"]==true;
    let collect=|start:i64|->V{
        let date=chrono::DateTime::from_timestamp_millis(start+KST)
            .map(|dt|dt.format("%Y-%m-%d").to_string())
            .unwrap_or_default();
        let mut total=0u64;
        let mut ok=0u64;
        let mut issue=0u64;
        let mut outputs=0u64;
        let mut skipped=0u64;
        for (at,r) in &rows{
            if *at<start||*at>=start+DAY{continue}
            total+=1;
            let state=r["state"].as_str().unwrap_or("");
            let check=r["check"].as_str().unwrap_or("");
            let is_issue=matches!(state,"error"|"failed"|"interrupted"|"timed_out"|"timeout"|"uncertain"|"missing"|"unavailable")
                ||matches!(check,"fail"|"unknown");
            if is_issue{issue+=1}
            else if matches!(state,"succeeded"|"ok"|"done"){ok+=1}
            else if state=="skipped"{skipped+=1}
            if r["result"]==true{outputs+=1}
        }
        json!({"date":date,"partial":limited&&oldest>=start,"total":total,"ok":ok,"issue":issue,"outputs":outputs,"skipped":skipped})
    };
    Some(json!({"today":collect(midnight),"yesterday":collect(midnight-DAY)}))
}

pub(super) struct PendingDays{
    start:Arc<AtomicI64>,
    task:tokio::task::JoinHandle<Option<V>>,
}

pub(super) fn start<F,Fut>(fetch:F)->PendingDays
where
    F:Fn(&'static str,Arc<AtomicI64>)->Fut+Send+'static,
    Fut:std::future::Future<Output=Option<V>>+Send,
{
    let start=Arc::new(AtomicI64::new(now_ms()));
    let s=start.clone();
    let task=tokio::spawn(async move{
        let first=fetch("/api/work-summary",s.clone()).await;
        let now=now_ms();
        let began=s.load(Ordering::SeqCst);
        if now<began{return None}
        let valid=first.as_ref().is_some_and(|r|r["local"]==true&&r["rows"].is_array());
        if !valid{return None}
        if kst_day(began)==kst_day(now){
            return first.as_ref().and_then(|r|daily(r,now));
        }
        if now-began>3000{return None}
        let second=fetch("/api/work-summary",s).await?;
        let end=now_ms();
        if end>=now&&kst_day(end)==kst_day(now)&&second["local"]==true{
            daily(&second,end)
        }else{
            None
        }
    });
    PendingDays{start,task}
}

impl PendingDays{
    pub(super) async fn finish(self)->Option<V>{
        let _=&self.start;
        self.task.await.ok().flatten()
    }
}
