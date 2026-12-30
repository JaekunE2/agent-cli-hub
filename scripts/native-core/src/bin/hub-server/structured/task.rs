use super::*;
mod context;

// A side turn is detached from the main terminal and cannot queue work or use its tools.
#[derive(Clone)]
pub(crate) struct Task(Arc<runtime::Job>,Arc<V>);
impl Task {
    pub(crate) fn prepare(c:&mut V,p:&V,t:&V,_token:&str)->Result<Self>{
        let account=text(&c["account"]);
        let active=crate::projects::options::login::matches(text(&c["agent"]),account);
        let a=if active||account.is_empty()||account=="default"&&matches!(text(&c["agent"]),"agy"|"cursor"){
            if matches!(text(&c["agent"]),"agy"|"cursor"){"local"}else{"default"}
        }else{account};
        let mut doc=json!({"id":c["id"],"agent":c["agent"],"messages":[]});
        let spec=json!({"agent":c["agent"],"account":a,"model":c["model"],"effort":c["effort"]});
        cli::bind(&mut doc,&spec)?;
        let mut history=rows(&c["messages"]).iter().rev().filter(|m|
            matches!(text(&m["role"]),"user"|"assistant")&&m["error"].is_null()&&m["secret"]!=true)
            .take(24).cloned().collect::<Vec<_>>();
        history.reverse();
        if history.last().is_none_or(|v|v["role"]!="user"){return Err(CONFLICT)}
        let source=crate::projects::details::chats::context::source(p,t,c);
        doc["messages"]=json!(history);
        Ok(Self(runtime::detached(doc,false,true)?,Arc::new(source)))
    }
    pub(crate) fn preview(&self)->String{
        self.0.reply_from(0,12000).unwrap_or_default()
    }
    pub(crate) async fn run(&self,h:&Hub)->Result<String>{
        let doc=self.0.context()?;
        let token=h.auth.token.clone();
        let source=self.1.clone();
        let doc=tokio::task::spawn_blocking(move||context::attach(doc,&source,&token)).await.map_err(|_|IO)??;
        cli::reply(h,&self.0,doc).await?;
        let reply=self.preview();
        if reply.trim().is_empty(){return Err((Code::BAD_GATEWAY,"CLI 응답이 비어 있습니다."))}
        Ok(crate::redaction::clean(&reply,&h.auth.token))
    }
}
