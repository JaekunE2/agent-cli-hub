use super::*;
use rank::review_rank;
fn number(name:&str,prefix:&str,suffix:&str)->Option<u64>{
    name.strip_prefix(prefix)?.strip_suffix(suffix)?.parse().ok()
}
pub fn check(r:&Path,c:&V)->(u64,V,V,Vec<String>,bool){
    let dir=r.join("reviews");
    let mut history=std::collections::BTreeMap::new();
    let mut last=None;
    let mut rounds=0;
    for f in fs::read_dir(&dir).into_iter().flatten().flatten(){
        let name=f.file_name().to_string_lossy().into_owned();
        if let Some(n)=number(&name,"gpt_review_r",".json"){history.insert(n,read(&f.path()).unwrap_or_default());}
        if number(&name,"gpt_review_r",".md").is_some(){rounds+=1}
        if let Some(n)=number(&name,"benchmark_r",".json"){
            if last.as_ref().is_none_or(|(prev,_)|n>*prev){last=Some((n,f.path()))}
        }
    }
    let sha=crate::pdf::hash(&r.join("paper/main.pdf")).ok();
    let mut errors=Vec::new();
    if sha.is_none(){errors.push("컴파일된 research/paper/main.pdf 없음".into())}
    let mut rec=V::Null;
    if let Some((n,v))=history.last_key_value(){
        rec=v["recommendation"].clone();
        if v.is_null(){errors.push(format!("gpt_review_r{n}.json 판정을 읽을 수 없음 — paper-review.exe review를 다시 실행"))}
        else{
            if v["pdf_sha"].as_str()!=sha.as_deref(){errors.push(format!("최신 리뷰(r{n})가 현재 PDF가 아닌 이전 버전 기준 — 수정한 PDF로 다시 리뷰"))}
            let min=strv(&c["min_recommendation"],"weak accept");
            let rating=strv(&rec,"unknown");
            if review_rank(rating.into())<review_rank(min.into()).max(0){errors.push(format!("리뷰 판정 \"{rating}\" < 기준 \"{min}\""))}
            if !dir.join(format!("gpt_response_r{n}.md")).is_file(){errors.push(format!("reviews/gpt_response_r{n}.md(항목별 대응) 없음"))}
        }
    }else{errors.push("외부 리뷰(paper-review.exe review) 결과 없음".into())}
    let bench=benchmark::check(last,c,sha,&mut errors);
    let scores:Vec<_>=history.values().filter(|v|!v.is_null()).map(|v|review_rank(strv(&v["recommendation"],"").into())).collect();
    let split=scores.len().saturating_sub(c["stall_rounds"].as_u64().unwrap_or(3) as usize);
    (rounds,rec,bench,errors,split>0&&scores[split..].iter().max()<=scores[..split].iter().max())
}
#[path="results/benchmark.rs"] mod benchmark;
