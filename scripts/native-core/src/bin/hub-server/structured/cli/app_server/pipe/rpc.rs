use super::*;

impl Pipe{
    // One handshake request is in flight per owned stdio connection. Notifications
    // and stale replies may be interleaved, including errors for a different ID.
    pub fn request(&mut self,id:u8,method:&str,params:V,end:Instant,
        stop:&watch::Receiver<bool>,shutdown:&watch::Receiver<bool>,broken:Fail)->Result<V>{
        self.send(json!({"id":id,"method":method,"params":params})).map_err(|_|broken)?;
        while Instant::now()<end && !*stop.borrow() && !*shutdown.borrow(){
            let Some(m)=self.next().map_err(|_|broken)? else{continue};
            if m["id"]!=id || !m["method"].is_null(){continue}
            if !m["error"].is_null(){return Err(failure::classify(&m["error"],broken))}
            return m.get("result").cloned().ok_or(broken)
        }
        Err(broken)
    }
}
