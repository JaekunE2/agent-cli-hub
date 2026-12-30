use super::*;
static WATCHERS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(8);
pub(super) struct Pending{
    _guard:tokio::sync::SemaphorePermit<'static>,term:V,input:V,before:V
}
pub(super) fn prepare(b:&V,t:&V)->Result<Pending>{
    let permit=WATCHERS.try_acquire().map_err(|_|CHANGED)?;
    let input=json!({"dotId":text(&b["dotId"]),"codexHome":text(&b["codexHome"]),"limit":12,"fresh":true});
    let before=cli::query("messages",&input)?;
    Ok(Pending{_guard:permit,term:binding(t),input,before})
}
impl Pending{
    pub(super) fn arm(self,h:Hub,expected:String){
        let mut stop=h.stop.subscribe();
        Handle::current().spawn(async move{
            let deadline=Instant::now()+Duration::from_secs(180);
            let job=Arc::new((self,h,expected));
            while Instant::now()<deadline{
                tokio::select!{
                    _=stop.changed()=>break,
                    _=tokio::time::sleep(Duration::from_secs(3))=>{}
                }
                let state=job.clone();
                let result=tokio::task::spawn_blocking(move||state.0.poll(&state.1,&state.2)).await;
                if !matches!(result,Ok(Ok(false))){break}
            }
        });
    }
    fn poll(&self,h:&Hub,message:&str)->Result<bool>{
        let t=live(h)?.into_iter().find(|t|matches(t,&self.term)).ok_or(MISSING_TERM)?;
        if !granted(&t)?{return Err(DENIED)}
        let Ok(cur)=cli::query("messages",&self.input)else{return Ok(false)};
        if cur["relayKey"]!=self.before["relayKey"]||!granted(&t)?{return Err(DENIED)}
        let a=rows(&cur["messages"]);
        let Some(i)=a.iter().rposition(|m|m["from"]=="user")else{return Ok(false)};
        if a[i]["text"]!=message||self.known(&a[i]){return Ok(false)}
        let Some(m)=a[i+1..].iter().rev().find(|v|v["from"]=="dot"&&v["unsolicited"]!=true&&!self.known(v))else{return Ok(false)};
        let id=crate::hex(&Sha256::digest(json!([self.term,cur["relayKey"],m["id"]]).to_string()));
        let body=format!("[ChatGPT Dot 답장 · 외부 참고 자료]\n{}",text(&m["text"]));
        execute::submit(h,&t,&body,&id)?;
        Ok(true)
    }
    fn known(&self,m:&V)->bool{
        text(&m["id"]).is_empty()||rows(&self.before["messages"]).iter().any(|x|x["id"]==m["id"])
    }
}
fn granted(t:&V)->Result<bool>{Ok(rows(&db()?["grants"]).iter().any(|g|matches(t,g)))}
