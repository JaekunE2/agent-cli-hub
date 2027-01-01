use super::*;

// Both transports address the same UTF-16 history, scoped to this PTY generation.
impl Term{
    fn cursor_prefix(&self,host:&Host)->String{
        format!("{}-{}-{}:",host.started,self.generation,self.started)
    }
    pub(crate) fn output_cursor(&self,host:&Host)->String{
        format!("{}{}",self.cursor_prefix(host),self.buf.end)
    }
    pub(crate) fn since(&self,host:&Host,cursor:&str)->Option<String>{
        let n=cursor.strip_prefix(&self.cursor_prefix(host))?.parse::<u64>().ok()?;
        let len=self.buf.end.checked_sub(n)?;
        if len>400000{return None}
        let data=self.buf.last(len as usize);
        (data.encode_utf16().count()==len as usize).then_some(data)
    }
}
pub fn read(host:&Host,t:&Term,b:&V)->Reply{
    if b.get("inputId").is_some(){
        let id=match key(b){Ok(id)=>id,Err(e)=>return e};
        return match t.recent.lookup(id,None){
            "OK"=>receipt(id,true),
            code=>conflict(code)
        }
    }
    let delta=b["cursor"].as_str().and_then(|c|t.since(host,c));
    let reset=delta.is_none();
    let data=delta.unwrap_or_else(||t.buf.last(400000));
    (200,json!({"ok":true,"cursor":t.output_cursor(host),"data":data,
        "sizes":t.buf.sizes(&data),"reset":reset,"cols":t.cols,"rows":t.rows,"exited":t.exited}))
}
