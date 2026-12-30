use super::*;
use std::collections::HashMap;
#[derive(Default)]
pub(crate) struct Args{
    pub separator:Option<usize>,
    pub words:Vec<String>,flags:HashMap<String,String>,
}
impl Args{
    pub fn parse(input:impl Iterator<Item=String>)->Result<Self>{
        let mut args=Self::default();
        let mut iter=input.peekable();
        while let Some(word)=iter.next(){
            if word=="--"{args.separator=Some(args.words.len());args.words.extend(iter);break}
            if word=="-n"{
                if args.flags.insert("n".into(),iter.next().ok_or("-n 값이 필요합니다.")?).is_some(){return Err("-n 중복".into())}
                continue
            }
            let Some(flag)=word.strip_prefix("--")else{args.words.push(word);continue};
            let (k,value)=if let Some((k,v))=flag.split_once('='){(k,v.to_owned())}
            else if matches!(flag,"overwrite"|"reset"|"think"|"no-think"|"stats"|"trust-new-tools"|"allow-hub-actions"|"temporary-sync"|"sync-clean"|"exclusive"|"dry"|"quiet"|"foreground"|"all"|"auto"|"no-screens"|"resend"|"clear-draft"|"no-enter"|"immediate"|"fast"|"no-fast"|"same-model"|"reply-back"|"handoff"|"verbose"|"no-skip-permissions"|"json"|"ai"|"auto-answer"|"wait"|"week"|"manual-ack"|"record"|"node-app"|"pause"|"force"|"require-reply"|"accept"|"board-only"|"cont"|"skip"|"interrupt"|"help"){(flag,String::new())}
            else{(flag,iter.next().filter(|s|!s.starts_with("--")).ok_or_else(||format!("--{flag} 값이 필요합니다."))?)};
            if k.is_empty()||args.flags.insert(k.into(),value).is_some(){return Err("중복되거나 빈 옵션입니다.".into())}
        }
        Ok(args)
    }
    pub fn pos(&self,n:usize)->&str{self.words.get(n).map_or("",String::as_str)}
    pub fn has(&self,k:&str)->bool{self.flags.contains_key(k)}
    pub fn get(&self,k:&str)->&str{self.or(k,"")}
    pub fn or<'a>(&'a self,k:&str,default:&'a str)->&'a str{self.flags.get(k).map_or(default,String::as_str)}
    pub fn need(&self,k:&str)->Result<&str>{
        let v=self.get(k);
        if v.trim().is_empty(){Err(format!("--{k} 값이 필요합니다."))}else{Ok(v)}
    }
    pub fn number(&self,k:&str)->Result<u64>{self.need(k)?.parse().map_err(|_|format!("--{k} 값은 숫자여야 합니다."))}
    pub fn limit(&self,default:usize)->Result<usize>{
        if !self.has("n"){return Ok(default)}
        let n=self.number("n")?;
        if !(1..=1000).contains(&n){return Err("출력 범위는 1~1000입니다.".into())}
        Ok(n as usize)
    }
    pub fn cwd(&self)->Result<PathBuf>{
        let cwd=PathBuf::from(self.or("cwd",self.or("cd",".")));
        std::path::absolute(&cwd).map_err(|_|"작업 폴더를 확인하세요.".into())
    }
}
#[test]
fn literal_gpu_command(){
    let args=Args::parse(["gpu","run","--exclusive","--quiet","--","program","--fast","--","-n"].into_iter().map(String::from)).unwrap();
    assert_eq!(args.separator,Some(2));
    assert!(args.has("quiet")&&args.has("exclusive")&&!args.has("fast"));
    assert_eq!(args.words[2..],["program","--fast","--","-n"]);
}

