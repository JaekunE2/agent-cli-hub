use super::*;
impl Browser{
    pub(super) async fn attach(&mut self)->Result<()>{
        let targets=self.call(false,"Target.getTargets",json!({})).await?;
        let id=targets["targetInfos"].as_array().ok_or(ERROR)?.iter()
            .find(|t|t["type"]=="page"&&t["url"]=="about:blank").and_then(|t|t["targetId"].as_str()).ok_or(ERROR)?;
        let session=self.call(false,"Target.attachToTarget",json!({"targetId":id,"flatten":true})).await?;
        self.session=session["sessionId"].as_str().ok_or(ERROR)?.into();
        self.tab("Network.enable",json!({})).await?;
        self.tab("Network.setBypassServiceWorker",json!({"bypass":true})).await?;
        self.tab("Fetch.enable",json!({"patterns":[{"urlPattern":"*","requestStage":"Request"}]})).await?;
        self.tab("Page.enable",json!({})).await?;
        if self.assets.is_some()||self.secret.is_some(){
            self.tab("Runtime.enable",json!({})).await?;
            self.tab("Log.enable",json!({})).await?;
        }
        self.tab("Emulation.setDeviceMetricsOverride",json!({"width":1280,"height":800,"deviceScaleFactor":1,"mobile":false})).await?;
        self.call(false,"Browser.setDownloadBehavior",json!({"behavior":"deny"})).await?;
        Ok(())
    }
    pub async fn visit(&mut self,path:&str)->Result<()>{
        if !path.starts_with('/')||path.contains(['\\','\n','\r']){return Err(ERROR)}
        let url=format!("{}{path}",self.origin);
        let nav=self.tab("Page.navigate",json!({"url":url})).await?;
        if nav["errorText"].is_string(){return Err("편집 화면을 불러오지 못했습니다.")}
        Ok(())
    }
}
