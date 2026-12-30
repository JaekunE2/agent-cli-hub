use super::*;
use regex::{Regex,RegexBuilder};

pub struct Filter{
    pub session:String,pub cwd:String,pub agent:String,pub role:String,pub after:i64,
    pub since:u64,pub until:u64,pub auto:bool,pub code:bool,pub pattern:Option<Regex>,pub terms:Vec<String>,
}
impl Filter{
    pub fn parse(q:&Params)->Result<Self>{
        let get=|k:&str|q.get(k).map_or("",String::as_str);
        let flag=|k:&str|get(k)=="1";
        let stamp=|k:&str|get(k).parse().unwrap_or(0);
        let query=get("q").trim();
        let session=get("session");
        let invalid=bad("검색 위치를 확인하세요.");
        let after=if session.is_empty(){-1}else{
            if !files::valid(session.strip_prefix("chat-").or_else(||session.strip_prefix("gemini-")).unwrap_or(session)){
                return Err(invalid)
            }
            get("after").parse::<i64>().ok().filter(|n|*n>=-1).ok_or(invalid)?
        };
        if query.chars().count()>512 || get("cwd").len()>4096{return Err(bad("검색어가 너무 깁니다."))}
        let mut terms=vec![];
        let mut pattern=None;
        if !query.is_empty() && flag("regex") {
            if query.encode_utf16().count()>120{return Err(bad("정규식 길이는 120자 이하여야 합니다."))}
            pattern=Some(RegexBuilder::new(query).case_insensitive(true).size_limit(512*1024)
                .build().map_err(|_|bad("정규식 문법이나 길이를 확인하세요."))?);
        }else{
            terms.extend(query.split_whitespace().map(str::to_lowercase));
        }
        Ok(Self{session:session.into(),cwd:get("cwd").to_lowercase(),agent:get("agent").into(),
            role:get("role").into(),after,since:stamp("since"),until:stamp("until"),
            auto:flag("auto"),code:flag("code"),pattern,terms})
    }
    pub fn matched(&self,s:&str,meta:&str)->Option<usize>{
        if let Some(pattern)=&self.pattern{return pattern.find(s).map(|m|s[..m.start()].chars().count())}
        let lower=s.to_lowercase();
        let mut pos=usize::MAX;
        for term in &self.terms{
            if let Some(i)=lower.find(term){pos=pos.min(i)}
            else if !meta.contains(term){return None}
        }
        (pos!=usize::MAX).then(||lower[..pos].chars().count())
    }
}
