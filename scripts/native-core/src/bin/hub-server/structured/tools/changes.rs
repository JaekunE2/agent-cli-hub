use super::*;
mod schema;
mod approval;
mod command;
mod preview;
mod patch;
#[cfg(test)] mod tests;

impl Scope{
    pub fn enable_reviews(&mut self,h:&Hub,job:&Arc<Job>,doc:&V,server:&V)->bool{
        if self.restricted(){return false}
        if approval::eligible(job,doc,server,"editScope"){self.review=Some(h.stop.subscribe())}
        if approval::eligible(job,doc,server,"commandScope"){self.commands=Some(h.stop.subscribe())}
        self.review.is_some()||self.commands.is_some()
    }
}
pub(super) fn schemas(list:&mut Vec<V>,scope:&Scope){
    if scope.review.is_some(){schema::append(list)}
    if scope.commands.is_some(){
        list.push(json!({"type":"function","function":{"name":"run_command","parameters":command::schema(),
            "description":"Request local approval for a host executable and discrete arguments in the main workspace. No shell expansion or inline script field."}}))
    }
}

pub(super) async fn run(job:&Arc<Job>,stop:watch::Receiver<bool>,token:&str,name:&str,raw:&str)->Result<String>{
    let command=matches!(name,"run_command"|"exec");
    let spec=if command{command::schema()}else{schema::parameters(name).ok_or(BLOCKED)?};
    job.tool(name,"running")?;
    let (owner,key,token)=(job.clone(),name.to_owned(),token.to_owned());
    let args=if raw.len()>256000{None}else{serde_json::from_str(raw).ok().and_then(|v|
        tool_args::prepare(name,v,&spec).ok())};
    job.blocking_change(move||{
        let result=if command{
            args.ok_or(command::INVALID).and_then(|a|command::run(&owner,stop.clone(),token,a))
        }else{
            args.ok_or(approval::UNSAFE).and_then(|a|approval::run(&owner,stop.clone(),token,key.clone(),a))
        };
        let interrupted=*owner.cancel().borrow()||*stop.borrow();
        match result{
            Ok(out)=>{
                if command{
                    if out["ok"]==true{owner.tool(&key,"done")?}
                    else{owner.rejected(&key,"execution","프로그램이 오류로 종료됐습니다.")?}
                }
                Ok(out.to_string())
            }
            Err(e)=>{
                if interrupted&&(e==CONFLICT||e==command::DECLINED||e==approval::DECLINED){
                    owner.tool(&key,"stopped")?
                }else{
                    let reason=if e.0.is_server_error(){"execution"}else{"denied"};
                    owner.rejected(&key,reason,e.1)?
                }
                Err(e)
            }
        }
    }).await
}
