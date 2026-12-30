use super::*;
fn failed(msg:&str)->bool{
    msg.lines().any(|l|l.starts_with("Command was killed")||l.starts_with("Command timed out")||
        l.strip_prefix("Command exited with code ").and_then(|s|s.split(|c:char|!c.is_ascii_digit()&&c!='-').next())
            .and_then(|n|n.parse::<i32>().ok()).is_some_and(|n|n!=0))
}
impl Activity{
    pub(super) fn system(&mut self,msg:&str,ts:i64){
        let Some(at)=msg.lines().find(|s|s.starts_with("[Message]")&&s.contains("sender="))else{return};
        let Some(sender)=at.split_whitespace().find_map(|s|s.strip_prefix("sender="))else{return};
        if sender=="system"&&at.contains("All your subagents and background tasks have been stopped due to server restart"){
            for r in &mut self.tasks{
                if r["status"]=="running"{r["status"]="stopped".into();r["finishedAt"]=ts.into()}
            }
            return
        }
        let Some(id)=key(sender,&self.session)else{return};
        let Some(t)=self.tasks.iter_mut().find(|t|t["id"]==id&&t["status"]=="running")else{return};
        let Some((_,body))=msg.split_once("content=")else{return};
        let body=body.split("</SYSTEM_MESSAGE>").next().unwrap_or("").trim();
        let (content,canceled)=if body.starts_with("Task id "){
            let Some(rest)=body.strip_prefix(&format!("Task id \"{sender}\" "))else{return};
            let Some((status,value))=rest.split_once(" with result:")else{return};
            if !matches!(status,"finished"|"was canceled"|"was cancelled"){return}
            (value.trim(),status!="finished")
        }else{(body,false)};
        t["status"]=json!(if canceled||failed(content){"stopped"}else{"done"});
        t["finishedAt"]=ts.into();
        t["lastMessage"]=json!(crate::redaction::clean(content,"").chars().take(12000).collect::<String>());
    }
}
