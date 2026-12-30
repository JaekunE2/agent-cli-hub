use super::*;

impl Job{
    pub fn tool(&self,name:&str,outcome:&'static str)->Result<()>{
        self.record(name,outcome,None,None)
    }
    pub fn rejected(&self,name:&str,reason:&str,detail:&str)->Result<()>{
        self.record(name,"failed",Some((reason,detail)),None)
    }
    pub fn applied(&self,name:&str,receipt:V)->Result<()>{
        self.record(name,"done",None,Some(receipt))
    }
    fn record(&self,name:&str,outcome:&'static str,info:Option<(&str,&str)>,receipt:Option<V>)->Result<()>{
        let mut live=self.live.lock().map_err(|_|IO)?;
        if let Some(t)=self.tracker.get(){t.tool(name,outcome)}
        let mut row=json!({"name":name,"outcome":outcome});
        if let Some(data)=receipt{row["recovery"]=data}
        if let Some((reason,detail))=info{
            row["reason"]=json!(reason);
            row["detail"]=json!(detail);
        }
        if outcome=="running"{
            live.phase=if name=="hub_log"{"history"}else{"tool"};
            if live.tools.len()>=256{return Err(bad("도구 호출 수를 확인하세요."))}
            live.tools.push(row);
        }else{
            if let Some(tool)=live.tools.iter_mut().find(|v|v["name"]==name && v["outcome"]=="running"){
                *tool=row;
            }else if live.tools.len()<256{
                live.tools.push(row);
            }
            live.phase=if live.tools.iter().any(|v|v["outcome"]=="running"){"tool"}else{""};
        }
        live.seq+=1;
        self.changed.send_modify(|i|*i+=1);
        Ok(())
    }
}
