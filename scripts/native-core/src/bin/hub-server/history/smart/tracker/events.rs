use super::*;
impl Tracker{
    pub(crate) fn delta(&self,chunk:&str)->String{
        let Ok(mut data)=self.inner.lock()else{return String::new()};
        if data.done{return String::new()}
        let Data{lines,report,..}=&mut *data;
        let mut changed=false;
        let out=lines.write(chunk,false,|m|changed|=report.report(m,millis()));
        if changed{self.publish(&mut data)}
        out
    }
    pub(crate) fn waiting(&self,value:bool){
        let Ok(mut data)=self.inner.lock()else{return};
        if !data.done&&data.report.waiting(value,millis()){self.publish(&mut data)}
    }
    pub(crate) fn tool(&self,name:&str,outcome:&str){
        let Ok(mut data)=self.inner.lock()else{return};
        if data.done{return}
        let now=millis();
        data.report.tool(name,outcome,now);
        if outcome=="running"&&now-data.latest>=1000{self.publish(&mut data)}
    }
    pub(crate) fn finish(&self,raw:&str,status:&str)->String{
        let mut lines=Lines::default();
        let Ok(mut data)=self.inner.lock()else{return lines.write(raw,true,|_|{})};
        let now=millis();
        let out=lines.write(raw,true,|m|{if !data.done{data.report.report(m,now);}});
        if !data.done{
            data.done=true;
            data.report.finish(&out,status,now);
            self.publish(&mut data);
        }
        out
    }
}
