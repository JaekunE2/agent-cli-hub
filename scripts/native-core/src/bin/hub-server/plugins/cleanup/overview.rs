use super::*;
use std::time::Instant;
static TRASH:Mutex<Option<(Instant,V)>>=Mutex::new(None);

fn trash(c:&V,fresh:bool)->Result<V>{
    let mut cache=TRASH.lock().map_err(|_|IO)?;
    if !fresh{if let Some((at,v))=&*cache{
        if at.elapsed()<Duration::from_secs(120){return Ok(v.clone())}
    }}
    let out=worker::call(c,false,&["status"])?;
    *cache=Some((Instant::now(),out.clone()));
    Ok(out)
}

pub(super) async fn main(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return reply(Err(DENIED))}
    reply(task(move||{
        let cfg=options::settings()?;
        let state=load()?;
        let mut last=state["last"].clone();
        let top=reports::top(&last);
        if last.is_object(){
            for level in ["safe","confirm"]{
                if last[level].is_object(){last[level]["reportMd"]=reports::name(&last[level]["reportMd"])}
            }
            last["report"]=reports::name(&last["report"]);
        }
        let main=h.port==7777;
        let status=if main{trash(&cfg,q.contains_key("fresh")).unwrap_or_else(|e|json!({"error":e.1}))}else{json!({})};
        let pending=rows(&state["pending"]).iter().map(|p|json!({
            "id":p["id"],"kind":p["kind"],"title":p["title"],"at":p["at"],
            "brief":p["payload"]["brief"],"reportMd":reports::name(&p["payload"]["reportMd"])
        })).collect::<Vec<_>>();
        let history=rows(&state["history"]);
        Ok(json!({"main":main,"settings":options::public(&cfg),"schedule":cfg["schedule"],"last":last,"top":top,
            "pending":pending,"history":&history[..history.len().min(20)],"trash":rows(&status["trash"]),"error":status["error"],
            "busy":BUSY.try_lock().is_err()}))
    }).await)
}
