use super::*;
impl Runtime{
    pub(super) async fn funnel(&mut self,h:&Hub,b:Option<&V>)->Result<V>{
        let op=b.map(|v|text(&v["action"])).unwrap_or("status");
        if !matches!(op,"status"|"on"|"off"){return Err(BAD)}
        let (host,active,blocked)=tokio::task::spawn_blocking(||{
            let host=tail::name()?;
            let (active,blocked)=tail::status(&host,443,true)?;
            Ok((host,active,blocked))
        }).await.map_err(|_|IO)??;
        if blocked&&op!="status"{return Err(CHANGED)}
        let origin=format!("https://{host}");
        let on=match op{"on"=>true,"off"=>false,_=>active};
        let mut fresh=None;
        if on&&!blocked&&self.bridge.as_ref().is_none_or(|g|g.stopped()){
            if !pickle::active(7792){return Err((Code::CONFLICT,"피클 수신 포트 7792를 확인하세요."))}
            let listener=TcpListener::bind(("127.0.0.1",tail::BRIDGE)).await.map_err(|_|CHANGED)?;
            let g=Gate::new(h.clone(),Mode::Bridge,origin.clone())?;
            fresh=Some((g,listener));
        }
        if on!=active{
            if !on&&self.bridge.as_ref().is_none_or(|g|g.stopped()){return Err(CHANGED)}
            tokio::task::spawn_blocking(move||tail::apply(&host,if active{443}else{0},if on{443}else{0},true,||Ok(())))
                .await.map_err(|_|IO)??;
        }
        if let Some((g,l))=fresh{g.serve(l);self.bridge=Some(g)}
        if on&&!blocked{
            if let Some(g)=&self.bridge{
                if g.auth.lock().unwrap().origin!=origin{g.change_origin(origin.clone())?}
            }
        }
        if !on||blocked{
            if let Some(g)=self.bridge.take(){g.shutdown()}
        }
        let ready=self.bridge.as_ref().is_some_and(|g|!g.stopped()&&g.auth.lock().unwrap().origin==origin)
            &&pickle::active(7792);
        Ok(json!({"active":on,"alreadyExisted":active,"blocked":blocked,"ready":ready,"url":format!("{origin}/pickle")}))
    }
}
pub(in crate::remote::access) async fn funnel(h:&Hub,op:&str)->Result<V>{
    if !enabled()||h.port!=7777{return Err(NO)}
    let mut s=STORE.lock().await;
    s.funnel(h,Some(&json!({"action":op}))).await
}
