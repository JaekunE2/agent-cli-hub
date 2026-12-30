use super::*;
impl Player{
    pub async fn show(&mut self)->Result<()>{
        self.draft.sheet=None;
        self.served.lock().map_err(|_|IO)?.clear();
        self.browser.reset().await.map_err(|_|IO)?;
        self.browser.size(self.width,self.height).await.map_err(|_|IO)?;
        if self.worker.is_some(){
            self.browser.visit("/").await.map_err(|_|CONFLICT)?;
            return self.settle().await;
        }
        let path=self.entry.split('/').map(|s|percent_encoding::utf8_percent_encode(s,percent_encoding::NON_ALPHANUMERIC)
            .to_string()).collect::<Vec<_>>().join("/");
        self.browser.visit(&format!("/{path}")).await.map_err(|_|CONFLICT)?;
        self.settle().await?;
        self.refresh_css().await
    }
    pub async fn settle(&mut self)->Result<()>{
        let start=Instant::now();
        let mut changed=start;
        let mut count=self.browser.activity;
        while changed.elapsed().as_millis()<140{
            if start.elapsed().as_secs()>=4{return Err(CONFLICT)}
            self.browser.tab("Page.getLayoutMetrics",json!({})).await.map_err(|_|IO)?;
            if self.browser.activity!=count{count=self.browser.activity;changed=Instant::now()}
            sleep(Duration::from_millis(35)).await;
        }
        Ok(())
    }
    pub(super) async fn act(&mut self,a:&V)->std::result::Result<(),&'static str>{
        let start=Instant::now();
        loop{
            let r=match self.browser.find(text(&a["selector"])).await{
                Ok(t) if a["type"]=="fill"=>self.browser.edit(&t,text(&a["text"])).await,
                Ok(t)=>self.browser.click(t.id).await,
                Err(e) if e=="요소가 없습니다."&&start.elapsed().as_secs()<4=>{
                    sleep(Duration::from_millis(80)).await;continue
                }
                Err(e)=>Err(e)
            };
            return r
        }
    }
    pub async fn frame(&mut self)->Result<V>{
        self.settle().await?;
        let mut view=self.browser.frame(self.width,self.height).await.map_err(|_|IO)?;
        if let Some(tx)=&self.browser.capture{let _=tx.try_send(text(&view["image"]).to_owned());}
        view["count"]=json!(self.actions.len());
        view["selectors"]=json!(self.selected);
        view["selector"]=json!(self.selected.last().map_or("",String::as_str));
        self.describe(&mut view).await?;
        view["dynamic"]=json!(self.worker.is_some());
        if let Some(w)=&self.worker{view["port"]=json!(w.port);}
        Ok(view)
    }
}
