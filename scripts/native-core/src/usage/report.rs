use super::*;

#[derive(Default)]
pub struct Cache{
    epoch:u64,
    fetched:i64,
    result:Option<(Instant,V)>
}
impl Cache{
    fn hit(&self,start:Instant,force:bool)->Option<V>{
        let (t,v)=self.result.as_ref()?;
        let ttl=if v["data"]["stale"]==true||v["data"]["available"]!=true{5}else{60};
        if *t>=start||!force&&t.elapsed()<Duration::from_secs(ttl){Some(v.clone())}else{None}
    }
}
impl Usage{
    pub fn invalidate(&self){
        let mut c=self.cache.lock().unwrap();
        *c=Cache{epoch:c.epoch.wrapping_add(1),..Default::default()};
    }
    pub async fn report(&self,force:bool)->V{
        let start=Instant::now();
        if let Some(v)=self.cache.lock().unwrap().hit(start,force){return v}
        let _guard=self.loading.lock().await;
        let epoch={
            let c=self.cache.lock().unwrap();
            if let Some(v)=c.hit(start,force){return v}
            c.epoch
        };
        let path=if force{"usage?force=1"}else{"usage"};
        let req=self.http.get(format!("{}/api/{path}",self.base)).timeout(Duration::from_secs(45));
        let result=response(req).await.and_then(|(code,data)|{
            if code!=200{return Err("unexpected")}
            sanitize::usage(&data).ok_or("unexpected")
        });
        let mut c=self.cache.lock().unwrap();
        if c.epoch!=epoch{
            return json!({"at":0,"data":{"available":false,"error":"Account list changed"}})
        }
        let refused=result.as_ref().err()==Some(&"refused");
        let data=match result{
            Ok(v)=>{c.fetched=millis();v}
            Err(code)=>{
                let mut data=c.result.as_ref().map(|(_,v)|v["data"].clone()).unwrap_or_default();
                if data["available"]==true{data["stale"]=json!(true)}
                else{data=json!({"available":false,"error":format!("AI usage dashboard unavailable ({code})")})}
                data
            }
        };
        let out=json!({"at":c.fetched,"data":data,"refused":refused});
        c.result=Some((Instant::now(),out.clone()));
        out
    }
}
