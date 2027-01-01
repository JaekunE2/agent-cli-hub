use super::*;
impl Output{
    pub(super) fn line(&mut self,line:&[u8],job:&Job)->Result<()>{
        let Some(data)=line.trim_ascii().strip_prefix(b"data:") else{return Ok(())};
        let data=data.trim_ascii();
        if data==b"[DONE]"{self.finished=true;self.done=true;return Ok(())}
        if data.is_empty(){return Ok(())}
        let v:V=match serde_json::from_slice(data){
            Ok(v)=>v,
            Err(_) if self.finished=>return Ok(()),
            Err(_)=>return Err(FORMAT),
        };
        self.accept(v,job,false)
    }
    pub(super) fn accept(&mut self,v:V,job:&Job,full:bool)->Result<()>{
        if !self.finished&&!v["error"].is_null(){
            return Err((Code::BAD_GATEWAY,"응답을 받는 중 모델 서버가 오류를 반환했습니다."))
        }
        let usage=&v["usage"];
        if let (Some(input),Some(output))=(usage["prompt_tokens"].as_u64(),usage["completion_tokens"].as_u64()){
            if input<=u32::MAX as u64&&output<=u32::MAX as u64{self.usage=Some((input,output))}
        }
        if self.finished{return Ok(())}
        let Some(choice)=v["choices"].get(0)else{return Ok(())};
        let d=if full{&choice["message"]}else{&choice["delta"]};
        let part=self.filter.accept(text(&d["content"]));
        if !part.is_empty(){
            if self.text.is_empty()&&self.separate{job.delta("\n\n")?}
            job.delta(&part)?;
            self.text.push_str(&part)
        }else if self.text.is_empty()&&(self.filter.hidden()||!text(&d["reasoning"]).is_empty()||
            !text(&d["reasoning_content"]).is_empty()){
            job.phase("thinking")?
        }
        if !d["tool_calls"].is_null(){
            tools::append(&mut self.calls,d["tool_calls"].as_array().ok_or(FORMAT)?)?
        }
        match text(&choice["finish_reason"]){
            ""=>self.finished=full,
            "stop"|"tool_calls"=>self.finished=true,
            "length"=>return Err(bad("모델 출력 길이 한도에 도달했습니다.")),
            "loop"=>return Err(bad("모델이 같은 응답을 반복해 생성을 중단했습니다.")),
            "content_filter"=>return Err(bad("모델 서버가 콘텐츠 필터로 응답을 종료했습니다.")),
            _=>return Err(FORMAT)
        }
        Ok(())
    }
    pub(super) fn complete(self)->Result<Self>{
        if !self.finished{return Err((Code::BAD_GATEWAY,"모델 서버가 응답 완료 신호를 보내기 전에 연결을 닫았습니다."))}
        if self.calls.is_empty()&&self.filter.hidden(){
            return Err((Code::BAD_GATEWAY,"모델이 사용자 답변 대신 내부 추론 형식을 반환했습니다."))
        }
        Ok(self)
    }
}
