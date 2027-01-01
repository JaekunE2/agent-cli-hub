use super::*;
impl Search<'_>{
    pub(super) fn excerpt(&mut self,title:&str,body:&str)->Option<String>{
        let mut candidate=None;
        for line in body.lines().filter(|s|!s.is_empty()){
            if self.full(){break}
            let raw=format!("{title}\n{line}");
            match query::matches(&raw.to_lowercase(),&self.words,&self.retry){
                Some(true)=>return Some(raw),
                Some(false) if candidate.is_none()=>candidate=Some(raw),
                _=>{}
            }
        }
        candidate.or_else(||query::matches(&title.to_lowercase(),&self.words,&self.retry).map(|_|title.into()))
    }
    pub(super) fn add(&mut self,raw:&str,reply:&str,role:&str,mut src:V){
        if self.full(){return}
        let q=turns::summary(raw,self.token);
        let a=turns::summary(reply,self.token);
        if q.is_empty(){return}
        let title=text(&src["title"]);
        let lower=format!("{q} {a} {title}").to_lowercase();
        let Some(exact)=query::matches(&lower,&self.words,&self.retry)else{return};
        let kind=if matches!(role,"user"|"note"){decisions::classify(&q,&a)}else{"기록"};
        let confidence=if ["추정","확인 필요","예상","추측","아마","possibly","probably"].iter().any(|v|lower.contains(v)){
            "추정"
        }else if matches!(role,"user"|"note")&&decisions::state(decisions::classify(&q,"")){"사용자 결정"}else{"관측"};
        let key=q.split_whitespace().collect::<Vec<_>>().join(" ").trim_end_matches(['.','!']).to_lowercase();
        let topic=if decisions::state(kind){decisions::topic(&key)}else{String::new()};
        let body=if a.is_empty(){q.clone()}else{format!("{q}\n작업 응답 · {a}")};
        src["key"]=json!(hash(&format!("{src}{body}")));
        self.rows.push(json!({"key":key,"topic":topic,"kind":kind,"confidence":confidence,
            "text":body,"source":src,"exact":exact}));
    }
}
