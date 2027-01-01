use super::*;

impl Job {
    fn changed(&self) {self.changed.send_modify(|i|*i+=1)}
    pub fn view(&self,q: &Params) -> Result<V> {
        let live = self.live.lock().map_err(|_| IO)?;
        Ok(view::make(&live.doc,Some(&live),q))
    }
    pub fn provider_report(&self,report:V)->Result<()>{
        self.live.lock().map_err(|_|IO)?.provider_report=report;
        Ok(())
    }
    pub fn reply(&self) -> Result<String> {
        self.reply_from(0,150000)
    }
    pub fn reply_from(&self,offset:usize,left:usize)->Result<String>{
        let live=self.live.lock().map_err(|_|IO)?;
        Ok(live.partial.get(offset..).unwrap_or_default().chars().take(left).collect())
    }
    pub fn context(&self) -> Result<V> {
        let state = self.live.lock().map_err(|_| IO)?;
        Ok(state.doc.clone())
    }
    pub fn cancel(&self) -> watch::Receiver<bool> {self.stop.subscribe()}
    pub fn explicit_cli(&self) -> bool {self.cli}
    pub fn remote(&self) -> bool {self.remote}
    pub fn stop(&self) -> Result<()> {
        self.live.lock().map_err(|_| IO)?.doc["status"] = json!("stopping");
        self.stop.send_replace(true);
        self.changed();
        Ok(())
    }
    pub fn update(&self,doc: &V) -> Result<()> {
        self.live.lock().map_err(|_| IO)?.doc["queue"] = doc["queue"].clone();
        self.changed();
        Ok(())
    }
    pub fn phase(&self,phase:&'static str)->Result<()>{
        let mut live=self.live.lock().map_err(|_|IO)?;
        if live.phase!=phase {live.phase=phase;self.changed()}
        Ok(())
    }
    pub fn delta(&self,s: &str) -> Result<()> {
        if s.is_empty() || *self.stop.borrow() {return Ok(())}
        let mut live = self.live.lock().map_err(|_| IO)?;
        let clean;
        let s=if let Some(t)=self.tracker.get(){
            if live.raw.len()+s.len()>1200000{return Err(bad("모델 응답 길이 한도를 초과했습니다."))}
            live.raw.push_str(s);
            clean=t.delta(s);
            if clean.is_empty(){return Ok(())}
            clean.as_str()
        }else{s};
        let units=live.units+s.encode_utf16().count();
        if units > 300000 {return Err(bad("모델 응답 길이 한도를 초과했습니다."))}
        live.units=units;
        live.phase="responding";
        live.partial.push_str(s);
        self.changed();
        Ok(())
    }
    pub fn questions(&self,item:&V,token:&str)->Result<()>{
        if item["questions"].is_array(){
            let mut live=self.live.lock().map_err(|_|IO)?;
            questions::append(&mut live.doc,item,token);
        }
        Ok(())
    }
}
