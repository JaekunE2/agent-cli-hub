use super::*;
use axum::response::{Response,IntoResponse,sse::{Sse,KeepAlive,Event}};
use std::convert::Infallible;
use tokio::time::sleep;

#[derive(Default)]
pub struct Cursor{bytes:usize,chars:usize,pub units:usize}
impl Cursor{
    pub fn take(&mut self,job:&Job)->Result<String>{
        let part=job.reply_from(self.bytes,150000usize.saturating_sub(self.chars))?;
        self.bytes+=part.len();
        self.chars+=part.chars().count();
        self.units+=part.encode_utf16().count();
        Ok(part)
    }
}
pub fn open(call:Arc<jobs::Call>,stop:watch::Receiver<bool>,row:&V)->Response{
    let mut meta=json!({});
    for key in ["jobId","agent","accountId","accountLabel","model","effort"]{meta[key]=row[key].clone()}
    let changed=call.job.changed.subscribe();
    let state=(call,changed,stop,Cursor::default(),Some(meta),false);
    let stream=futures_util::stream::unfold(state,|(call,mut rx,mut stop,mut cursor,mut first,done)|async move{
        if done{return None}
        let (event,data,last)=if let Some(meta)=first.take(){("meta",meta,false)}else{
            loop{
                if *stop.borrow(){return None}
                let complete=!call.running();
                let part=cursor.take(&call.job).ok()?;
                if !part.is_empty(){break ("delta",json!({"text":part}),false)}
                if complete{
                    let row=call.view().ok()?;
                    break (if row["ok"]==true{"done"}else{"error"},row,true)
                }
                tokio::select!{
                    _=stop.changed()=>return None,
                    change=rx.changed()=>{
                        if change.is_err(){return None}
                        sleep(Duration::from_millis(30)).await
                    }
                }
            }
        };
        let frame=Event::default().event(event).data(data.to_string());
        Some((Ok::<_,Infallible>(frame),(call,rx,stop,cursor,first,last)))
    });
    let ping=KeepAlive::default().interval(Duration::from_secs(3)).text("ping");
    ([("cache-control","no-store, no-transform"),("x-accel-buffering","no")],Sse::new(stream).keep_alive(ping)).into_response()
}

pub(crate) async fn sidechat(h: Hub,headers: HeaderMap,b: V) -> axum::response::Response {
    if headers.contains_key("x-relay-workflow")||b.get("workflowId").is_some(){
        return reply(workflow::run(h,headers,b).await).into_response()
    }
    let events=b["stream"]==true&&b["transport"]!="socket";
    let stop=h.stop.subscribe();
    let (status,Json(v))=submit(h,headers,b).await;
    if events&&status==Code::ACCEPTED{
        if let Ok(call)=jobs::find(text(&v["jobId"])){return open(call,stop,&v)}
    }
    (status,Json(v)).into_response()
}
