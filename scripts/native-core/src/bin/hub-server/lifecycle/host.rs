use super::*;
use tokio::time::{sleep,Duration,Instant};
pub(super) async fn call(h:&Hub,id:&str,op:&str,row:&V,term:&V,explicit:bool)->Result<V>{
    if h.stopping.load(std::sync::atomic::Ordering::SeqCst){return Err(offline())}
    let path=format!("http://127.0.0.1:{}/lifecycle",h.host.port);
    let r=h.host.client.post(path).header("x-token",&h.auth.token)
        .json(&json!({"hostPid":h.host.pid,"id":id,"op":op,"expected":row,"term":term,"explicit":explicit}))
        .send().await.map_err(|_|offline())?;
    let status=r.status();
    let v=r.json::<V>().await.map_err(|_|offline())?;
    if status==Code::NOT_FOUND||op=="send-trace"&&status==Code::CONFLICT{return Err((status,Json(v)))}
    if status==Code::CONFLICT{return Err(skip(text(&v["error"])))}
    if !status.is_success()||if op=="inspect"{v["id"]!=id||!v["generation"].is_u64()}else{v["ok"]!=true}{
        return Err(offline())
    }
    Ok(v)
}
pub(super) async fn inspect(h:&Hub,id:&str)->Result<V>{call(h,id,"inspect",&V::Null,&V::Null,false).await}
pub(super) async fn exited(h:&Hub,id:&str,prior:&V)->Result<V>{wait_exit(h,id,prior,false).await}
pub(super) async fn wait_exit(h:&Hub,id:&str,prior:&V,graceful:bool)->Result<V>{
    let until=Instant::now()+Duration::from_secs(7);
    let mut delay=100;
    loop{
        sleep(Duration::from_millis(delay)).await;
        let t=inspect(h,id).await?;
        if ["hostStarted","generation","startedAt","sessionId","pid"].iter().any(|k|t[*k]!=prior[*k]){
            return Err(skip("종료하는 동안 세션이 변경되었습니다."))
        }
        if t["exited"]==0{return Ok(t)}
        if !t["exited"].is_null()||(!graceful&&t["retiring"]!=true)||Instant::now()>=until{
            return Err(skip("CLI의 정상 종료를 확인하지 못해 터미널을 보존했습니다."))
        }
        delay=(delay*2).min(500);
    }
}
pub(super) async fn children(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<HashMap<String,String>>)->Reply{
    if !sessions::local(&headers){return denied()}
    details(h,q,false).await
}
pub(crate) async fn details(h:Hub,q:HashMap<String,String>,remote:bool)->Reply{
    let Some(id)=q.get("id")else{return skip("터미널 ID를 확인하세요.")};
    let row=match inspect(&h,id).await{Ok(v)=>v,Err(e)=>return e};
    if q.get("startedAt").is_some_and(|s|s.parse::<u64>().ok()!=row["startedAt"].as_u64()){
        return skip("터미널이 변경되었습니다. 목록을 다시 확인하세요.")
    }
    let mut out=match call(&h,id,"children",&row,&V::Null,false).await{Ok(v)=>v,Err(e)=>return e};
    out["protected"]=true.into();
    out["groups"]=json!([]);
    #[cfg(windows)]
    if out["children"].as_array().is_some_and(|v|!v.is_empty()){
        let Some(pid)=row["pid"].as_u64().and_then(|p|u32::try_from(p).ok())else{return offline()};
        let direct=out["children"].clone();
        if let Ok(Some((children,groups)))=spawn_blocking(move||
            sessions::metrics::children::details(pid,&direct)).await{
            out["children"]=children;
            out["groups"]=groups;
        }else{out["partial"]=true.into()}
    }
    if remote{
        let groups=out["groups"].as_array().into_iter().flatten().map(|g|
            json!({"name":g["name"],"count":g["count"],"ramBytes":g["ramBytes"]})).collect::<Vec<_>>();
        return done(json!({"ok":true,"protected":true,"groups":groups,
            "childCount":out["children"].as_array().map(Vec::len),"partial":out["partial"]==true}))
    }
    for k in ["id","title","pid"]{out[k]=row[k].clone()}
    done(out)
}
