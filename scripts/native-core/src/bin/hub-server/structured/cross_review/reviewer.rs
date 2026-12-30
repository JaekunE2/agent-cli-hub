use super::*;

pub struct Target {
    pub local:bool,
    pub label:String,
    doc:V,
}

fn default_cross_reviewer(session_agent:&str)->&'static str{
    if session_agent.eq_ignore_ascii_case("codex"){"claude"}
    else if session_agent.eq_ignore_ascii_case("claude"){"codex"}
    else{"claude"}
}

pub async fn select(b:&V)->Result<Target>{
    if b.get("serverId").is_some() || b.get("model").is_some(){
        let (server,model)=(text(&b["serverId"]),text(&b["model"]));
        if server.is_empty() || model.is_empty(){return Err(UNSUPPORTED)}
        let row=registry::get(server).await?;
        let base=network::base(text(&row["url"]),true)?;
        let endpoint=crate::schedule::storage::digest(base.as_bytes());
        if !rows(&row["models"]).iter().any(|v|v==model){return Err(bad("지정한 API 리뷰 모델을 찾을 수 없습니다."))}
        let label=text(&row["label"]);
        let label=if label.is_empty(){server}else{label};
        Ok(Target{local:true,label:format!("API {label} / {model}"),
            doc:json!({"agent":"local","serverId":server,"account":model,"allowReadTools":false,"reviewServer":endpoint})})
    }else{
        let raw_agent=text(&b["reviewerAgent"]).trim();
        let agent=if !raw_agent.is_empty(){
            raw_agent.to_ascii_lowercase()
        }else{
            let session_agent=text(&b["sessionAgent"]).trim();
            if session_agent.is_empty(){return Err(UNSUPPORTED)}
            default_cross_reviewer(session_agent).to_owned()
        };
        if !matches!(agent.as_str(),"codex"|"claude"|"agy"){return Err(UNSUPPORTED)}
        Ok(Target{local:false,label:agent.clone(),doc:json!({"agent":agent,"account":"default"})})
    }
}

impl Target{
    pub fn for_pipeline(mut self,cfg:&V)->Result<Self>{
        if !self.local{
            let name=self.label.as_str();
            let account=text(&cfg["accounts"][name]);
            if !account.is_empty(){
                if !cli::accounts(name)?.iter().any(|row|row["id"]==account){return Err(UNSUPPORTED)}
                self.doc["account"]=json!(account);
            }
            cli::options(&mut self.doc,&json!({"model":cfg["models"][name],"effort":cfg["efforts"][name]}))?;
        }
        Ok(self)
    }
    pub async fn ask(&self,h:&Hub,prompt:String,mut stop:watch::Receiver<bool>)->Result<String>{
        let mut doc=self.doc.clone();
        doc["id"]=json!(uuid()?);
        doc["messages"]=json!([{"role":"user","text":prompt}]);
        let job=runtime::detached(doc,false,true)?;
        let mut shutdown=h.stop.subscribe();
        if *stop.borrow() || *shutdown.borrow(){return Err(FAILED)}
        if self.local{
            tokio::select!{
                _=stop.changed()=>return Err(FAILED),
                _=shutdown.changed()=>return Err(FAILED),
                result=tokio::time::timeout(Duration::from_secs(120),provider::call(h,&job))=>{
                    result.map_err(|_|FAILED)?.map_err(|_|FAILED)?;
                }
            }
        }else{
            let call=provider::call(h,&job);
            tokio::pin!(call);
            tokio::select!{
                _=stop.changed()=>{job.stop()?;let _=call.await;return Err(FAILED)},
                r=&mut call=>r.map_err(|_|FAILED)?,
            }
        }
        let text=job.reply()?;
        if text.trim().is_empty() || text.trim_start().starts_with("<|start|>assistant<|channel|>"){return Err(FAILED)}
        Ok(crate::redaction::clean(&text,&h.auth.token))
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    #[tokio::test]
    async fn select_reviewer_agent_defaults_and_validation(){
        assert!(select(&json!({})).await.is_err());
        assert_eq!(select(&json!({"sessionAgent":"codex"})).await.unwrap().label,"claude");
        assert_eq!(select(&json!({"sessionAgent":"claude"})).await.unwrap().label,"codex");
        assert_eq!(select(&json!({"sessionAgent":"agy"})).await.unwrap().label,"claude");
        assert_eq!(select(&json!({"reviewerAgent":"codex","sessionAgent":"codex"})).await.unwrap().label,"codex");
        assert!(select(&json!({"reviewerAgent":"cmd"})).await.is_err());
    }
}
