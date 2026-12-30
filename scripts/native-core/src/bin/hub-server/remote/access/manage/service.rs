use super::*;
impl Runtime{
    pub(super) async fn service(&mut self,h:&Hub,prefs:&mut V,change:Option<(File,u16)>)->Result<()>{
        let before=state::port(&prefs["https"],true)?;
        let after=change.as_ref().map_or(before,|v|v.1);
        if after==0&&before==0{return Ok(())}
        let dns=tokio::task::spawn_blocking(tail::name).await.map_err(|_|IO)??;
        let origin=if after==0{String::new()}else{origins::private(&dns,after)?};
        let mut listener=None;
        let mut next=None;
        if after!=0&&self.https.as_ref().is_none_or(|g|g.stopped()){
            listener=Some(TcpListener::bind(("127.0.0.1",tail::PRIVATE)).await.map_err(|_|CHANGED)?);
            next=Some(Gate::new(h.clone(),Mode::Tail,origin.clone())?);
        }
        if let Some((file,_))=change{
            prefs["https"]=after.into();
            let value=prefs.clone();
            tokio::task::spawn_blocking(move||tail::apply(&dns,before,after,false,||file.save(&value)))
                .await.map_err(|_|IO)??;
        }else{
            let (active,_)=tokio::task::spawn_blocking(move||tail::status(&dns,after,false)).await.map_err(|_|IO)??;
            if !active{return Err((Code::CONFLICT,"비공개 HTTPS 설정을 다시 적용하세요."))}
        }
        if let (Some(g),Some(l))=(next,listener){
            g.serve(l);
            self.https=Some(g);
        }else if after==0{
            if let Some(g)=self.https.take(){g.shutdown()}
        }else if let Some(g)=&self.https{
            if g.auth.lock().unwrap().origin!=origin{
                g.change_origin(origin)?;
            }
        }
        Ok(())
    }
}
