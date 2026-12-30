use super::*;
mod probe;
#[cfg(windows)]
mod windows;
async fn info(d:&Drive)->Option<V>{
    let req=d.request(Method::GET,"info").ok()?;
    client::value(req.timeout(Duration::from_millis(2500))).await.ok()
}

async fn health(d:&'static Drive)->V{
    let drive=probe::letter(d,false);
    let (server,letter)=tokio::join!(info(d),drive);
    let ok=server.is_some();
    let data=server.unwrap_or_default();
    json!({"id":d.id,"label":d.label,"local":d.local,"letter":letter,
        "server":ok,"free":data["free"],"total":data["total"]})
}

pub(super) async fn check(headers:HeaderMap)->Reply{
    if !crate::sessions::local(&headers){return reply(Err(DENIED))}
    let mut tasks=tokio::task::JoinSet::new();
    for (i,d) in drives().iter().enumerate(){tasks.spawn(async move{(i,health(d).await)});}
    let mut entries=vec![V::Null;drives().len()];
    while let Some(Ok((i,row)))=tasks.join_next().await{entries[i]=row}
    reply(Ok(json!({"drives":entries})))
}

static BUSY:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
pub(super) async fn reconnect(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers)||h.port!=7777{return reply(Err(DENIED))}
    let Ok(d)=by_id(text(&b["id"]))else{return reply(Err(UNKNOWN))};
    if d.id=="gx10"{return reply(Err(BAD))}
    if b["preview"]==true{
        return reply(Ok(json!({"letter":d.letter,"unc":d.unc,"start":d.start})))
    }
    if b["confirmed"]!=true||b["letter"]!=json!(d.letter)||b["unc"]!=json!(d.unc)||b["start"]!=json!(d.start){
        return reply(Err(DENIED))
    }
    let Ok(_guard)=BUSY.try_lock()else{return reply(Err(CONFLICT))};
    #[cfg(windows)]
    return reply(run(d).await);
    #[cfg(not(windows))]
    reply(Err(DENIED))
}

#[cfg(windows)]
async fn run(d:&'static Drive)->Result<V>{
    let (server,mounted)=tokio::join!(info(d),probe::letter(d,true));
    let mut steps=vec![];
    if let (Some(letter),Some(unc))=(&d.letter,&d.unc){
        if !mounted.ok_or(DOWN)?{
            windows::map(letter,unc).await?;
            let _=probe::letter(d,true).await;
            steps.push(format!("{letter} 연결"));
        }
    }
    if server.is_none(){
        windows::start(d.start.as_deref().ok_or(DOWN)?).await?;
        steps.push("드라이브 서버 시작".into());
    }
    Ok(json!({"ok":true,"steps":steps}))
}
