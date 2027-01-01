use super::*;
impl Browser{
    pub async fn size(&mut self,width:u32,height:u32)->Result<()>{
        self.tab("Emulation.setDeviceMetricsOverride",json!({"width":width,"height":height,
            "deviceScaleFactor":1,"mobile":false})).await?;
        Ok(())
    }
    pub async fn reset(&mut self)->Result<()>{
        self.tab("Storage.clearDataForOrigin",json!({"origin":self.origin,"storageTypes":"all"})).await?;
        self.tab("Network.clearBrowserCookies",json!({})).await?;
        self.tab("Page.navigate",json!({"url":"about:blank"})).await?;
        self.console_errors=0;self.page_errors=0;
        self.step=0;self.activity=0;self.incidents.clear();self.network.clear();
        Ok(())
    }
    pub async fn contains(&mut self,label:&str)->Result<bool>{
        let data=self.tab("DOMSnapshot.captureSnapshot",json!({"computedStyles":["visibility"]})).await?;
        let doc=super::snapshot::document::Doc::read(&data)?;
        let mut visible=String::new();
        for i in 0..doc.count{
            if doc.tag(i)=="#text"&&doc.visible(i){
                visible.push_str(doc.text(i));visible.push(' ');
                if visible.len()>1048576{return Err("화면 텍스트가 너무 큽니다.")}
            }
        }
        Ok(visible.split_whitespace().collect::<Vec<_>>().join(" ").contains(&label.split_whitespace().collect::<Vec<_>>().join(" ")))
    }
    pub async fn frame(&mut self,w:u32,h:u32)->Result<V>{
        let metrics=self.tab("Page.getLayoutMetrics",json!({})).await?;
        let overflow=metrics["cssContentSize"]["width"].as_f64().ok_or(ERROR)?>w as f64+1.;
        let bytes=self.tab("Page.captureScreenshot",json!({"format":"jpeg","quality":80,"captureBeyondViewport":false})).await?;
        let image=bytes["data"].as_str().filter(|s|s.len()<4_000_000).ok_or(ERROR)?;
        Ok(json!({"width":w,"height":h,"image":image,"overflow":overflow,
            "incidents":self.incidents,"network":self.network}))
    }
}
