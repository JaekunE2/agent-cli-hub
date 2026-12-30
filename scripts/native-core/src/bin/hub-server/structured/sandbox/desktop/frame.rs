use super::*;
#[cfg(test)]mod tests;
use std::{io::{Read,Write,Seek},sync::atomic::Ordering};

impl Link{
    pub(super) fn send(&mut self,events:Vec<V>,close:bool)->Result<()>{
        self.seq=self.seq.checked_add(1).ok_or(CLOSED)?;
        let data=json!({"seq":self.seq,"events":events,"close":close});
        self.input.set_len(0).and_then(|_|self.input.rewind()).map_err(|_|CLOSED)?;
        writeln!(self.input,"{data}").map_err(|_|CLOSED)
    }
    fn poll(&mut self)->Result<Option<Vec<u8>>>{
        let mut head=[0;8];
        self.frame.rewind().map_err(|_|CLOSED)?;
        if self.frame.read_exact(&mut head).is_err() || head[..4]!=self.seq.to_le_bytes(){return Ok(None)}
        let n=u32::from_le_bytes(head[4..].try_into().unwrap()) as usize;
        if n>2*1024*1024{return Err(CLOSED)}
        if n<4{return Ok(None)}
        let mut data=vec![0;n];
        if self.frame.read_exact(&mut data).is_err() || !data.starts_with(&[255,216]) || !data.ends_with(&[255,217]){
            return Ok(None)
        }
        Ok(Some(data))
    }
    pub(super) fn next(&mut self,events:Vec<V>,initial:bool,binary:bool)->Result<Response>{
        self.send(events,false)?;
        let timeout=Duration::from_secs(if initial{15}else{3});
        let started=Instant::now();
        while started.elapsed()<timeout && !self.closed.load(Ordering::Acquire){
            if let Some(image)=self.poll()?{
                self.last=Instant::now();
                if image==self.image{
                    return Ok(if binary{Code::NO_CONTENT.into_response()}else{Json(json!({})).into_response()})
                }
                self.image=image;
                if binary{
                    return Ok(([("content-type","image/jpeg")],self.image.clone()).into_response())
                }
                use base64::{engine::general_purpose::STANDARD,Engine};
                let mut v=json!({"image":STANDARD.encode(&self.image)});
                if initial{v["token"]=json!(self.token);v["binaryFrames"]=json!(true)}
                return Ok(Json(v).into_response())
            }
            std::thread::sleep(Duration::from_millis(12));
        }
        Err(CLOSED)
    }
}
impl Drop for Link{
    fn drop(&mut self){let _=self.send(vec![],true);}
}
