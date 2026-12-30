use super::*;
mod child;
mod probe;
mod start;
use start::launch;
struct Tunnel{g:Arc<Gate>,minutes:u64}
static CURRENT:Mutex<Option<Tunnel>>=Mutex::new(None);
pub(super) fn shutdown(){
    if let Ok(mut item)=CURRENT.lock(){if let Some(t)=item.take(){t.g.shutdown()}}
}
fn status(qr:bool)->V{
    let state=CURRENT.lock().unwrap();
    let Some(Tunnel{g,minutes})=state.as_ref()else{return json!({"state":"off"})};
    let a=g.auth.lock().unwrap();
    if g.stopped()||a.expired(){return json!({"state":"off","issue":a.issue})}
    if !a.ready{return json!({"state":"starting","minutes":minutes,"retryAt":a.retry_at,"checking":a.checking})}
    let image=if qr&&!a.code.is_empty(){crate::relay::qr_image(&a.origin)}else{None};
    json!({"state":"ready","minutes":minutes,"expires":a.expires,"url":a.origin,"code":a.code,"qr":image})
}
type Params=Query<HashMap<String,String>>;
pub(super) async fn info(State(h):State<Hub>,headers:HeaderMap,Query(q):Params)->Reply{
    if !local(&h,&headers){return error(NO)}
    (Code::OK,Json(status(q.contains_key("qr"))))
}
pub(super) async fn update(State(h):State<Hub>,headers:HeaderMap,Query(q):Params,Json(b):Json<V>)->Reply{
    if !local(&h,&headers){return error(NO)}
    match text(&b["action"]){
        "stop"=>shutdown(),
        "start"|"reconnect"=>{
            if !enabled(){return error(NO)}
            let Ok(listener)=TcpListener::bind(("127.0.0.1",0)).await else{return error(IO)};
            if let Err(e)=launch(h,&b,listener){return error(e)}
        }
        _=>return error(BAD),
    }
    (Code::OK,Json(status(q.contains_key("qr"))))
}
fn fail(g:&Gate,issue:&'static str){
    if !g.stopped(){
        g.auth.lock().unwrap().issue=issue;
        g.shutdown()
    }
}
