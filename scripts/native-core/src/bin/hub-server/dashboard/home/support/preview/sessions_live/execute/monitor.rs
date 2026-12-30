use super::*;
pub(in super::super::super) struct Monitor{
    pub(super) id:String,pub(super) rx:mpsc::Receiver<Ask>,pub(super) paused:bool,
    pub(super) assisted:bool,pub(super) manual:Vec<V>
}
impl Monitor{
    pub(in super::super::super) async fn update(&mut self,p:&mut Player,name:&str,index:usize)->Result<()>{
        let progress=json!({"device":name,"index":index,"total":p.actions.len()});
        if let Some(row)=LIVE.lock().map_err(|_|IO)?.get_mut(&self.id){
            row.value["progress"]=progress.clone()
        }
        let until=Clock::now()+Duration::from_secs(180);
        loop{
            let (request,tx)=if self.paused{
                timeout_at(until,self.rx.recv()).await.map_err(|_|StatusCode::REQUEST_TIMEOUT)?.ok_or(MISSING)?
            }else if let Ok(v)=self.rx.try_recv(){v}else{break};
            if tx.is_closed(){continue}
            let result=self.handle(p,request,&progress).await;
            let _=tx.send(result);
            if !self.paused{break}
        }
        Ok(())
    }
    async fn handle(&mut self,p:&mut Player,mut b:V,progress:&V)->Result<V>{
        match text(&b["action"]){
            "pause"=>self.paused=true,
            "resume" if self.paused=>{self.paused=false;return Ok(json!({"resumed":true}))}
            "click"|"fill" if self.paused=>{
                b["op"]=b["action"].take();
                std::mem::swap(&mut self.manual,&mut p.actions);
                let result=control::manual::interact(p,&b).await;
                std::mem::swap(&mut self.manual,&mut p.actions);
                result?;
                self.assisted=true;
            }
            ""=>{},
            _=>return Err(CONFLICT)
        }
        let mut f=p.frame().await?;
        f["manualCount"]=json!(self.manual.len());
        f["paused"]=json!(self.paused);
        f["requested"]=json!(false);
        f["progress"]=progress.clone();
        Ok(f)
    }
}
