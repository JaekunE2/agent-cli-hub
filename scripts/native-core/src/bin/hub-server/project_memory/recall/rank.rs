use super::*;
use std::collections::HashSet;
mod shared;
pub(in crate::project_memory) use shared::lookup;

use super::super::query::terms;
pub(super) type Hit<'a>=(&'static str,&'a V,Option<&'a V>);
pub(super) fn project<'a>(query:&str,notes:&'a [V],sid:&str,uses:&V)->Vec<Hit<'a>>{
    let words=terms(query);
    let follow=["이어서","이전 작업","계속해","이어가","남은 작업","continue","resume"].iter().any(|s|query.contains(s));
    let mut unique=HashSet::new();
    let mut choices=std::collections::HashMap::new();
    let mut hits=vec![];
    for n in notes{
        let body=text(&n["preview"]);
        let (first,answer)=body.split_once("\n작업 응답 · ").unwrap_or((body,""));
        let request=first.trim_start_matches("사용자 요청 · ").to_lowercase();
        let kind=decisions::classify(&request,answer);
        let same=!sid.is_empty()&&n["session"]==sid;
        if kind.is_empty()||(kind=="세션"&&!same)||!unique.insert(request.clone()){continue}
        let topic=decisions::topic(&request);
        let answer=answer.to_lowercase();
        let mut score=words.iter().map(|w|if request.contains(w){4}else if answer.contains(w){1}else{0}).sum::<i32>();
        if decisions::state(kind)&&!topic.is_empty(){
            if let Some(i)=choices.get(&topic).copied(){
                let (_,current,_,prior):&mut (i32,&str,&V,Option<&V>)=&mut hits[i];
                if prior.is_none()&&*current!=kind{*prior=Some(n)}
                continue
            }
            if kind=="기각된 결정"&&decisions::repeated(&topic,&answer,query){score+=8}
        }
        if score==0&&!follow&&kind!="사용자 선호"{continue}
        if same{score+=2}else if n["related"]==true{score+=1}
        if same&&follow&&n["checkpoint"]==true{score+=1}
        if decisions::state(kind)&&!topic.is_empty(){choices.insert(topic,hits.len());}
        score+=usage::weight(uses,text(&n["id"]),kind);
        hits.push((score,kind,n,None));
    }
    if hits.is_empty()&&!words.is_empty(){
        let retry=query::fallback(&words);
        if !retry.is_empty(){
            unique.clear();
            for n in notes{
                let preview=text(&n["preview"]);
                let body=query::canonical(&preview.to_lowercase());
                if !retry.iter().all(|w|body.contains(w)){continue}
                let (q,a)=preview.split_once("\n작업 응답 · ").unwrap_or((preview,""));
                let k=decisions::classify(q.trim_start_matches("사용자 요청 · "),a);
                if k.is_empty()||k=="세션"&&n["session"]!=sid||!unique.insert(q.to_lowercase()){continue}
                hits.push((usage::weight(uses,text(&n["id"]),k),k,n,None));
            }
        }
    }
    hits.sort_by_key(|(score,..)|-*score);
    hits.into_iter().take(3).map(|(_,kind,n,prior)|(kind,n,prior)).collect()
}
