use super::*;

pub(super) fn safe(value:&str)->bool{
    !value.chars().any(|c|c.is_control()||matches!(c,'\u{2028}'..='\u{202e}'|'\u{2060}'..='\u{206f}'|
        '\u{200b}'..='\u{200f}'|'\u{061c}'|'\u{feff}'))&&
        redaction::clean(value,&env::var("CCD_TOKEN").unwrap_or_default())==value
}

impl Approved{
    pub(in crate::llm::agent) fn call(&self,f:&V)->Result<V>{
        self.preflight(false)?;
        let input=&f["arguments"];
        arguments::check(&self.meta["parameters"],input)?;
        let (meta,path,_manifest,_source)=store::approved(&self.dir,&self.name)?;
        if meta!=self.meta{return Err(BAD.into())}
        let timeout=meta["timeout_s"].as_u64().unwrap_or(120).clamp(5,120);
        let title=format!("도구 {} ({}) · {}초 · 실행 파일 {} · 소스 {} · 작업 폴더 {} · 인자 {}",
            self.name,text(&meta["approvedHash"]),timeout,self.exe.display(),path.display(),self.cwd.display(),input);
        if !safe(&title)||title.len()>3072{return Err(BAD.into())}
        let nonce=unique()?;
        let expected=&nonce[..8];
        eprintln!("{title}\n파일 변경과 네트워크 접근이 가능하며 결과는 로컬 모델에 전달됩니다.\n이번에만 허용하려면 {expected} 입력, 취소는 Enter");
        let mut answer=String::new();
        std::io::stdin().read_line(&mut answer).map_err(|_|DENIED)?;
        if answer.trim()!=expected{return Err(DENIED.into())}
        let (latest,src,_manifest2,_source2)=store::approved(&self.dir,&self.name)?;
        if latest!=meta||src!=path{return Err(BAD.into())}
        let output=execution::run(self,&src,input,timeout)?;
        Ok(json!({"role":"tool","tool_name":self.name,"content":output}))
    }
}
