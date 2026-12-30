use super::*;

#[derive(Default)]
struct Live {reply:String,usage:V}

static ACTIVE:LazyLock<Mutex<HashMap<String,Live>>>=LazyLock::new(Mutex::default);

pub struct Guard(String);
impl Guard {
    pub fn reserve(id:String)->Result<Self>{
        let mut busy=ACTIVE.lock().map_err(|_|IO)?;
        if busy.contains_key(&id){return Err((Code::CONFLICT,"이 대화에서 요청을 처리 중입니다."))}
        busy.insert(id.clone(),Live::default());
        Ok(Self(id))
    }
}
impl Drop for Guard {
    fn drop(&mut self){if let Ok(mut busy)=ACTIVE.lock(){busy.remove(&self.0);}}
}

pub fn update(id:&str,delta:&str,usage:&V)->Result<()> {
    let mut jobs=ACTIVE.lock().map_err(|_|IO)?;
    if let Some(live)=jobs.get_mut(id) {
        if live.reply.len()+delta.len()<=1024*1024 {live.reply.push_str(delta)}
        if let Some(obj)=usage.as_object(){
            for key in ["promptTokenCount","candidatesTokenCount","totalTokenCount","thoughtsTokenCount","cachedContentTokenCount"]{
                if let Some(n)=obj.get(key).and_then(V::as_u64){live.usage[key]=json!(n)}
            }
        }
    }
    Ok(())
}

pub fn decorate(mut out:V)->Result<V> {
    let jobs=ACTIVE.lock().map_err(|_|IO)?;
    if let Some(job)=jobs.get(text(&out["id"])) {
        out["status"]=json!("working");
        out["partial"]=json!(job.reply);
        if !job.usage.is_null(){out["usage"]=job.usage.clone();}
    }
    Ok(out)
}
