use super::*;
mod state;
mod execute;
mod stt;
mod summary;
pub(super) use state::history;
static ACTIVE:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());

pub(in crate::plugins) fn start(h:&Hub){
    if !crate::instance::enabled(h.port,"CCD_WATCHDOG"){return}
    let mut stop=h.stop.subscribe();
    let Ok(opt)=cfg()else{return};
    let schedule=&opt["schedule"];
    let Ok(at)=chrono::NaiveTime::parse_from_str(text(&schedule["at"]),"%H:%M")else{return};
    let days=schedule["days"].as_u64().unwrap_or(1).min(365);
    tokio::spawn(async move{
        loop{
            let now=crate::local_time::now().unwrap_or_else(||chrono::Utc::now().naive_utc());
            if now.time()>=at{
                let date=now.date()-chrono::Duration::days(days as i64);
                let _=begin(date.to_string(),true).await;
            }
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(Duration::from_secs(60))=>{}
            }
        }
    });
}
pub(super) async fn run(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Response{
    render(async{
        check(&headers)?;
        if h.port!=7777{return Err(DENIED)}
        begin(paths::day(&q)?,false).await
    }.await)
}
async fn begin(day:String,scheduled:bool)->Result<V>{
    let guard=ACTIVE.try_lock().map_err(|_|CONFLICT)?;
    let date=day.clone();
    task(move||state::accept(&date,scheduled)).await?;
    let reply=json!({"ok":true,"started":true,"date":day});
    tokio::spawn(async move{
        let _guard=guard;
        let mut stage="source";
        let outcome=process(&day,&mut stage).await;
        let _=task(move||state::finish(&day,stage,outcome)).await;
    });
    Ok(reply)
}
async fn process(day:&str,stage:&mut &'static str)->Result<()>{
    if cfg()?["pipeline"]["command"].is_array(){
        *stage="pipeline";
        return execute::custom(day,"pipeline").await
    }
    let records=source::recordings(day).await?;
    if records.is_empty(){return Ok(())}
    *stage="stt";
    if records.iter().any(|r|!r["transcript"].is_string()){
        stt::run(day,records).await?;
    }
    *stage="summary";
    summary::write(day).await?;
    *stage="upload";
    summary::upload(day).await
}
