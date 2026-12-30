use super::*;
mod catalog;
mod session;
use session::Conn;
#[derive(Clone)]
pub(crate) struct Reader{
    root:PathBuf,port:u16,servers:HashMap<String,[u8;32]>,
}
impl Reader{
    pub(crate) fn names(&self)->Vec<&str>{
        let mut names=self.servers.keys().map(String::as_str).collect::<Vec<_>>();
        names.sort_unstable();
        names
    }
    fn config(&self,name:&str)->Option<V>{
        if self.root!=vault().ok()?{return None}
        let cfg=catalog::registry(&self.root)?.get(name)?.clone();
        if *self.servers.get(name)?!=stamp(&cfg)||!recent(&self.root,name,&cfg){return None}
        Some(cfg)
    }
    async fn checked(&self,name:&str)->Option<V>{
        let (reader,name)=(self.clone(),name.to_owned());
        tokio::task::spawn_blocking(move||reader.config(&name)).await.ok()?
    }
    pub(crate) async fn list(&self,name:&str)->Option<V>{
        let mut conn=Conn::open(self,name).await?;
        conn.tools().await
    }
    pub(crate) async fn read(&self,name:&str,tool:&V,args:&V)->Option<String>{
        let mut conn=Conn::open(self,name).await?;
        // Recheck the discovered name, annotations and schema after the user
        // approves and the server reconnects. Never retry a dispatched call.
        if !conn.tools().await?.as_array()?.contains(tool){return None}
        self.checked(name).await?;
        let body=json!({"name":tool["name"],"arguments":args});
        let result=conn.session.request("tools/call",body,10).await?;
        if result["isError"]==true{return None}
        let text=result["content"].as_array()?.iter().filter(|v|v["type"]=="text")
            .filter_map(|v|v["text"].as_str()).collect::<Vec<_>>().join("\n");
        Some(text.chars().take(12000).collect())
    }
}
