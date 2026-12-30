use super::*;
mod summary;
#[cfg(test)]
mod tests;
pub(super) const COMMANDS:[&str;7]=["/help","/start","/ls","/read","/gpu","/accounts","/status"];
fn private(m:&V,from:&V,allowed:&HashSet<i64>)->Option<i64>{
    let id=user(&from["id"])?;
    (m["chat"]["type"]=="private"&&user(&m["chat"]["id"])==Some(id)&&from["is_bot"]!=true&&
        allowed.contains(&id)).then_some(id)
}
impl Bridge<'_>{
    pub(super) async fn poll(&mut self)->Result<()>{
        let mut offset=self.state.value["offset"].as_u64().unwrap_or(0);
        let updates=self.call("getUpdates",json!({"offset":offset,"timeout":8,"limit":25,
            "allowed_updates":["message","callback_query"]})).await?;
        for update in list(&updates){
            let Some(n)=update["update_id"].as_u64().filter(|n|*n>=offset)else{continue};
            offset=n.checked_add(1).ok_or(BAD)?;
            self.state.value["offset"]=json!(offset);
            self.state.save()?;
            let cb=&update["callback_query"];
            if let Some(id)=private(&cb["message"],&cb["from"],&self.cfg.users){
                let _=self.call("answerCallbackQuery",json!({"callback_query_id":cb["id"]})).await;
                let msg=if self.decision(id,cb).is_ok(){"확인 내용을 저장했습니다."}else{"요청이 만료되었거나 변경됐습니다. 허브에서 확인하세요."};
                self.message(id,msg,V::Null).await?;
                continue
            }
            let m=&update["message"];
            let Some(id)=private(m,&m["from"],&self.cfg.users)else{continue};
            let mut words=text(&m["text"]).split_whitespace();
            let op=words.next().unwrap_or("");
            if op=="/start"&&self.cfg.users.len()==1&&self.state.owner(&self.cfg.users).is_none(){
                self.state.value["owner"]=json!(id);
                self.state.save()?;
            }
            let result=summary::render(self,op,words.next().unwrap_or("")).await;
            let msg=result.as_deref().unwrap_or("허브 연결을 확인하세요.");
            self.message(id,msg,V::Null).await?;
        }
        if let Some(owner)=self.state.owner(&self.cfg.users){self.watch(owner).await?}
        Ok(())
    }
}
