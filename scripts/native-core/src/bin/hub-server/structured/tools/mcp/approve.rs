use super::*;
const ALLOW:&str="이 호출 승인";
impl Control{
    pub(super) async fn approve(&self,job:&Arc<Job>,name:&str,tool:&str,args:&V,token:&str)->Result<()>{
        if !args.is_object(){return Err(INVALID)}
        let detail=format!("{name} / {tool}\n{args}");
        if detail.encode_utf16().count()>1750||detail.chars().any(|c|matches!(c,
            '\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'|'\u{200b}'|'\u{200e}'|'\u{200f}'))||
            crate::redaction::clean(&detail,token)!=detail{return Err(INVALID)}
        let q=json!({"title":format!("로컬 MCP 읽기 호출 승인\n{detail}\n서버와 전달할 값을 확인하세요."),
            "options":["거부",ALLOW]});
        let (job,token,stop)=(job.clone(),token.to_owned(),self.stop.clone());
        let reply=spawn_blocking(move||job.ask(&q,&token,&stop)).await.map_err(|_|IO)??;
        if reply.as_deref()!=Some(ALLOW)|| *self.stop.borrow(){return Err(DENY)}
        Ok(())
    }
}
