use super::*;
#[cfg(test)] mod tests;

#[derive(Default)]
struct Stream {
    output: String,
    id:String,
    finished: bool,
    block: Vec<u8>,
    line: Vec<u8>,
    total: usize,
}

impl Stream {
    fn consume(&mut self)->Result<()> {
        let data=std::mem::take(&mut self.block);
        if data.is_empty() || data.trim_ascii()==b"[DONE]" {return Ok(())}
        let v:V=serde_json::from_slice(&data).map_err(|_|FORMAT)?;
        if !v["error"].is_null() || !v["promptFeedback"]["blockReason"].is_null() {return Err(HTTP)}
        let candidate=&v["candidates"][0];
        if let Some(reason)=candidate["finishReason"].as_str(){self.finished=reason=="STOP"}
        let start=self.output.len();
        for part in rows(&candidate["content"]["parts"]) {
            if part["thought"].is_null() || part["thought"]==false {self.output.push_str(text(&part["text"]))}
        }
        if !self.id.is_empty(){write::live::update(&self.id,&self.output[start..],&v["usageMetadata"])?;}
        Ok(())
    }
    fn push(&mut self,chunk:&[u8])->Result<()> {
        self.total+=chunk.len();
        if self.total>MAX{return Err(FORMAT)}
        for &byte in chunk {
            if byte!=b'\n' {self.line.push(byte);continue}
            if self.line.last()==Some(&b'\r'){self.line.pop();}
            if self.line.is_empty(){self.consume()?}
            else if let Some(value)=self.line.strip_prefix(b"data:") {
                self.block.extend_from_slice(value.trim_ascii_start());
                self.block.push(b'\n');
            }
            self.line.clear();
        }
        Ok(())
    }
    fn finish(mut self)->Result<V> {
        self.total=0;
        self.push(b"\n\n")?;
        if !self.finished || self.output.trim().is_empty(){return Err(FORMAT)}
        Ok(json!({"role":"model","parts":[{"text":self.output}]}))
    }
}

pub async fn read(mut r:reqwest::Response,id:&str)->Result<V> {
    let mut s=Stream{id:id.to_owned(),..Stream::default()};
    while let Some(chunk)=r.chunk().await.map_err(|_|HTTP)? {s.push(&chunk)?}
    s.finish()
}

#[test]
fn split_without_private_thoughts() {
    let s="data: {\"candidates\":[{\"finishReason\":\"STOP\",\"content\":{\"parts\":[{\"thought\":true,\"text\":\"omit\"},{\"text\":\"답\"}]}}]}\r\n\r\n";
    let mut stream=Stream::default();
    for b in s.as_bytes().chunks(1){stream.push(b).unwrap()}
    assert_eq!(stream.finish().unwrap()["parts"][0]["text"],"답");
    assert!(Stream::default().finish().is_err());
}
