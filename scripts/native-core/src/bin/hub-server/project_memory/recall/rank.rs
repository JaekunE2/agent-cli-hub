use super::*;
use std::collections::HashSet;
mod shared;
pub(in crate::project_memory) use shared::lookup;

fn terms(query:&str)->Vec<String>{
    static TERM:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"[\p{L}\p{N}._-]{2,50}").unwrap());
    static SUFFIX:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"^([가-힣]{2,}?)(?:에서|으로|에게|을|를|은|는|이|가|의|에|와|과|로)$").unwrap());
    let mut seen=HashSet::new();
    TERM.find_iter(&query.to_lowercase()).map(|t|SUFFIX.replace(t.as_str(),"$1").into_owned())
        .filter(|s|!matches!(s.as_str(),"작업"|"진행"|"해줘"|"수정"|"다시"|"추가"|"해주세요"|"앞으로"|
            "이제부터"|"항상"|"the"|"and"|"this")&&seen.insert(s.clone())).take(32).collect()
}
pub(super) fn project<'a>(query:&str,notes:&'a [V],sid:&str)->Vec<(&'static str,&'a V)>{
    let words=terms(query);
    let follow=["이어서","이전 작업","계속해","이어가","남은 작업","continue","resume"].iter().any(|s|query.contains(s));
    static TOPIC:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"^(?:(?:앞으로|항상|이제부터)\s+)?(.{2,36}?)(?:은|는)\s+").unwrap());
    let mut used=HashSet::new();
    let mut hits=vec![];
    for n in notes{
        let body=text(&n["preview"]);
        let (first,answer)=body.split_once("\n작업 응답 · ").unwrap_or((body,""));
        let request=first.trim_start_matches("사용자 요청 · ").to_lowercase();
        let kind=if answer.is_empty(){"기록"}else{turns::kind(&request,answer)};
        let same=!sid.is_empty()&&n["session"]==sid;
        if kind.is_empty()||(kind=="세션"&&!same){continue}
        let topic=matches!(kind,"결정"|"사용자 선호").then(||TOPIC.captures(&request)).flatten();
        let key=topic.map_or_else(||request.clone(),|v|format!("규칙:{}",&v[1]));
        if !used.insert(key){continue}
        let answer=answer.to_lowercase();
        let mut score=words.iter().map(|w|if request.contains(w){4}else if answer.contains(w){1}else{0}).sum::<i32>();
        if score==0&&!follow&&kind!="사용자 선호"{continue}
        if same{score+=2}else if n["related"]==true{score+=1}
        if kind=="결정"&&!follow{score+=2}
        if kind=="사용자 선호"{score+=1}
        hits.push((score,kind,n))
    }
    hits.sort_by_key(|(score,..)|-*score);
    hits.into_iter().take(3).map(|(_,kind,n)|(kind,n)).collect()
}
