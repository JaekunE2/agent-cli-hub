use super::*;
impl Usage{
    pub fn status(&self)->V{self.status.lock().unwrap().clone()}
    async fn probe(&self)->&'static str{
        // Windows can take just over two seconds to report a refused loopback connection.
        let timeout=if cfg!(windows)&&self.local{5}else{2};
        let req=self.http.get(format!("{}/api/meta",self.base)).timeout(Duration::from_secs(timeout));
        match response(req).await{
            Ok((200,v)) if v["shareMode"].is_boolean()&&v["readOnly"].is_boolean()=>"online",
            Ok(_)=>"unexpected",
            Err(code)=>code
        }
    }
    pub async fn health(&self,force:bool)->V{
        let start=Instant::now();
        let mut checked=self.checking.lock().await;
        if checked.is_some_and(|t|t>=start||!force&&t.elapsed()<Duration::from_secs(5)){
            return self.status()
        }
        let first=self.probe().await;
        let state=if first=="online"{first}else{
            tokio::time::sleep(Duration::from_millis(300)).await;
            match self.probe().await{
                "refused" if first=="refused"=>"offline",
                "refused"=>"unknown",
                second=>second
            }
        };
        let at=millis();
        let mut v=json!({"state":state,"ok":state=="online","checkedAt":at,"elapsedMs":start.elapsed().as_millis()});
        let mut old=self.status.lock().unwrap();
        if state=="online"{v["lastSuccess"]=json!(at)}
        else if let Some(t)=old.get("lastSuccess"){v["lastSuccess"]=t.clone()}
        *checked=Some(Instant::now());
        *old=v.clone();
        v
    }
}

#[tokio::test]
async fn refused_loopback_is_offline_for_startup(){
    let socket=std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let client=Usage::new(&format!("http://{}",socket.local_addr().unwrap())).unwrap();
    drop(socket);
    assert_eq!(client.health(true).await["state"],"offline");
}
