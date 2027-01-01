use super::*;
use crate::projects::details::verification::contract::WebVisualQaReport;
impl Player{
    async fn expect(&mut self,name:&str)->Result<()>{
        let b=&mut self.browser;
        timeout(Duration::from_secs(4),async{
            loop{
                if b.contains(name).await.map_err(|_|IO)?{break}
                sleep(Duration::from_millis(100)).await
            }
            Ok::<(),StatusCode>(())
        }).await.map_err(|_|CONFLICT)??;
        self.settle().await?;
        if !self.browser.contains(name).await.map_err(|_|IO)?{return Err(CONFLICT)}
        Ok(())
    }
    pub async fn check(&mut self,recipe:&V,mut observer:Option<&mut sessions_live::Monitor>)->Result<Vec<V>>{
        let mut results=vec![];
        self.actions=rows(&recipe["actions"]).to_vec();
        for (name,w,h) in [("desktop",1280,800),("mobile",390,844)]{
            let start=Instant::now();
            self.width=w;self.height=h;
            self.show().await?;
            let mut error=String::new();
            for (i,a) in rows(&recipe["actions"]).iter().enumerate(){
                if let Some(m)=observer.as_deref_mut(){m.update(self,name,i+1).await?}
                self.browser.step=i+1;
                if let Err(e)=self.act(a).await{
                    let task=if a["type"]=="fill"{"입력"}else{"클릭"};
                    let reason=if e=="검증용 브라우저 응답이 지연되고 있습니다."{"동작 시간 초과"}else{e};
                    error=format!("{}번째 {task} 실패 · {reason}",i+1);break
                }
            }
            if let Some(m)=observer.as_deref_mut(){m.update(self,name,self.actions.len()).await?}
            if error.is_empty()&&self.expect(text(&recipe["expected"])).await.is_err(){
                error="기대 문구 확인 실패".into()
            }
            let mut result=self.frame().await?;
            result["device"]=name.into();
            let qa=WebVisualQaReport::evaluate(format!("{w}x{h}"),result["overflow"].as_bool().ok_or(IO)?,
                self.browser.console_errors,self.browser.page_errors);
            result["passed"]=json!(error.is_empty()&&self.browser.incidents.is_empty()&&qa.is_pass());
            result["visualQa"]=json!(qa);
            result["error"]=error.into();
            result["elapsedMs"]=json!(start.elapsed().as_millis());
            results.push(result)
        }
        Ok(results)
    }
}
