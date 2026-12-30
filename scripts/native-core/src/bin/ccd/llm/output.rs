use super::*;
pub(super) const MAX:usize=8*1024*1024;
pub(super) const INCOMPLETE:&str="모델 응답이 비어 있거나 완료되지 않았습니다.";
const IO:&str="응답을 출력하지 못했습니다.";

pub(super) fn parse(bytes:&[u8])->Result<V>{
    let v:V=serde_json::from_slice(bytes).map_err(|_|INCOMPLETE)?;
    if !v.is_object()||!v["error"].is_null(){return Err("모델 서버가 오류를 반환했습니다.".into())}
    Ok(v)
}
pub(super) async fn json_response(mut r:reqwest::Response)->Result<V>{
    let mut bytes=vec![];
    while let Some(chunk)=r.chunk().await.map_err(|_|INCOMPLETE)?{
        if bytes.len()+chunk.len()>MAX{return Err(INCOMPLETE.into())}
        bytes.extend_from_slice(&chunk);
    }
    parse(&bytes)
}

pub(super) fn clean(s:&str)->String{
    s.chars().filter(|c|!c.is_control()||matches!(c,'\n'|'\t')).collect()
}

#[derive(Default)]
pub(super) struct Reply{
    channels:filter::Filter,
    content:String,
}
impl Reply{
    pub fn write(&mut self,raw:&str,a:&Args)->Result<()>{
        let part=clean(&self.channels.accept(raw));
        if part.is_empty(){return Ok(())}
        self.content.push_str(&part);
        if !a.has("json"){
            let mut stdout=std::io::stdout().lock();
            stdout.write_all(part.as_bytes()).and_then(|_|stdout.flush()).map_err(|_|IO)?;
        }
        Ok(())
    }
    pub fn finish(self,a:&Args,stats:&V)->Result<()>{
        if self.content.trim().is_empty()||self.channels.hidden(){return Err(INCOMPLETE.into())}
        if a.has("json"){
            let value:V=serde_json::from_str(&self.content).map_err(|_|"모델의 JSON 응답이 올바르지 않습니다.")?;
            print(&value)
        }else{println!()}
        if a.has("stats"){
            let count=|k:&str,alt:&str|stats[k].as_u64().or_else(||stats[alt].as_u64()).unwrap_or_default();
            let generated=count("eval_count","completion_tokens");
            let prompt=count("prompt_eval_count","prompt_tokens");
            let rate=stats["eval_duration"].as_u64().filter(|n|*n>0)
                .map(|ns|format!(", {:.1} tok/s",generated as f64*1e9/ns as f64)).unwrap_or_default();
            eprintln!("[llm] {generated} tokens{rate}, prompt {prompt} tokens")
        }
        Ok(())
    }
}
