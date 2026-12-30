use super::*;
impl Bridge{
    pub(in super::super) async fn apply(&self,op:&str,b:&V,previous:Option<&V>)->Result<V>{
        if self.status("jobs").await?["busy"]==true{return Err(BUSY)}
        let web=previous.is_some_and(|o|o["web"]==true);
        let current=if web{self.observe("web").await?}else{self.ui().await?};
        if previous.is_some_and(|old|*old!=current){return Err(COLLISION)}
        let clean=guard::action(&current,op,b)?;
        self.post(if web&&op=="tap"{"web/click"}else{op},&clean).await
    }
    async fn post(&self,op:&str,b:&V)->Result<V>{
        let raw=self.bytes(self.req(op,Method::POST)?.json(b)).await?;
        let v:V=serde_json::from_slice(&raw).map_err(|_|FAILED)?;
        if v["ok"]!=true{return Err(FAILED)}
        Ok(json!({"ok":true}))
    }
    pub(in super::super) async fn launch(&self,pkg:&str)->Result<V>{
        if pkg.len()>140||pkg.split('.').count()<2||!pkg.split('.').all(device::id)||guard::secret_text(pkg){return Err(INVALID)}
        if self.status("jobs").await?["busy"]==true{return Err(BUSY)}
        self.post("launch",&json!({"pkg":pkg})).await
    }
    pub(in super::super) async fn push(&self,q:&HashMap<String,String>,raw:Bytes)->Result<V>{
        if self.remote||q.len()!=1||raw.is_empty(){return Err(DENY)}
        let name=q.get("name").ok_or(INVALID)?;
        if !jobs::transfer::name(name)||name.contains(['\\','/',':'])||name.starts_with('.')||
            jobs::transfer::sensitive(&name.to_lowercase())||name.len()>160{return Err(DENY)}
        if !matches!(name.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str(),"txt"|"md"|"pdf"|"png"|"jpg"|"jpeg"|"csv"){return Err(DENY)}
        let r=self.req("push",Method::POST)?.query(&[("name",name)]).header("content-type","application/octet-stream").body(raw);
        let v:V=serde_json::from_slice(&self.bytes(r).await?).map_err(|_|FAILED)?;
        if v["ok"]!=true{return Err(FAILED)}
        Ok(json!({"ok":true,"name":name}))
    }
}
