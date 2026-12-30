use super::*;
use tokio::time::timeout;
const TIME:Duration=Duration::from_secs(14);

impl Control{
    async fn list(&mut self,server:&str)->Result<V>{
        self.discovered.retain(|_,(name,_)|name!=server);
        let items=timeout(TIME,self.reader.list(server)).await.ok().flatten().ok_or(UNAVAILABLE)?;
        let mut tools=vec![];
        for item in rows(&items){
            let name=text(&item["name"]);
            let label=name.replace('.',"_").chars().take(47).collect::<String>();
            let hash=crate::schedule::storage::digest(json!([server,name]).to_string().as_bytes());
            let alias=format!("mcp_{label}_{}",&hash[..12]);
            let mut row=item.clone();
            row["hubTool"]=json!(alias);
            tools.push(row);
            self.discovered.insert(alias,(server.to_owned(),item.clone()));
        }
        Ok(json!({"tools":tools}))
    }

    pub(in super::super) async fn run(&mut self,job:&Arc<Job>,token:&str,key:&str,raw:&str)->Result<V>{
        let b:V=serde_json::from_str(raw).map_err(|_|INVALID)?;
        let fields=b.as_object().ok_or(INVALID)?;
        let server=text(&b["server"]);
        if key=="list_mcp_tools"{
            if fields.len()!=1||server.is_empty(){return Err(INVALID)}
            return self.list(server).await
        }
        let ((name,tool),args)=if key=="call_mcp_tool"{
            if fields.keys().any(|k|!matches!(k.as_str(),"server"|"name"|"arguments")){return Err(INVALID)}
            let pair=self.discovered.values().find(|(n,item)|n==server&&item["name"]==b["name"]).ok_or(BLOCKED)?;
            (pair,b.get("arguments").cloned().unwrap_or_else(||json!({})))
        }else{(self.discovered.get(key).ok_or(BLOCKED)?,b)};
        let tool_name=text(&tool["name"]);
        self.approve(job,name,tool_name,&args,token).await?;
        let reply=timeout(TIME,self.reader.read(name,tool,&args)).await.ok().flatten().ok_or(UNAVAILABLE)?;
        Ok(json!({"name":tool_name,"text":reply}))
    }
}
