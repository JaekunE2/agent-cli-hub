use super::*;
use std::collections::HashSet;
#[cfg(test)]
mod experiment;

pub(super) fn matches(body:&str,words:&[String],retry:&[String])->Option<bool>{
    if words.iter().all(|w|body.contains(w)){return Some(true)}
    if retry.is_empty(){return None}
    let alt=canonical(body);
    retry.iter().all(|w|alt.contains(w)).then_some(false)
}
// Avoid compiling 50 copies of the Unicode classes on the first recall.
fn runs(source:&str)->impl Iterator<Item=&str>{
    static TERM:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"[\p{L}\p{N}._-]+").unwrap());
    TERM.find_iter(source).flat_map(|token|{
        let mut rest=token.as_str();
        std::iter::from_fn(move||{
            let end=rest.char_indices().nth(50).map_or(rest.len(),|(i,_)|i);
            let (part,next)=rest.split_at(end);
            rest=next;
            part.chars().nth(1).map(|_|part)
        })
    })
}
pub(super) fn terms(query:&str)->Vec<String>{
    static SUFFIX:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"^([가-힣]{2,}?)(?:에서|으로|에게|을|를|은|는|이|가|의|에|와|과|로)$").unwrap());
    let mut seen=HashSet::new();
    runs(&query.to_lowercase()).map(|t|SUFFIX.replace(t,"$1").into_owned())
        .filter(|s|!matches!(s.as_str(),"작업"|"진행"|"해줘"|"수정"|"다시"|"추가"|"해주세요"|"앞으로"|
            "이제부터"|"항상"|"the"|"and"|"this")&&seen.insert(s.clone())).take(32).collect()
}

// Drop generic words only for a second pass. Keep the same folders and sources.
pub(super) fn fallback(words:&[String])->Vec<String>{
    let relevant=words.iter().filter(|word|!matches!(word.as_str(),"프로젝트"|"대화"|"기록"|"관련"|"위키"|"공용"|"검색"|"내용"|"알려줘"|"찾아줘"|"찾아주세요"|"일단"|"for"|"you"|"please"|"search"))
        .cloned().collect::<Vec<_>>().join(" ");
    let mut seen=HashSet::new();
    canonical(&relevant).split_whitespace().filter(|s|seen.insert(*s)).map(str::to_owned).collect()
}

pub(super) fn canonical(body:&str)->String{
    let mut s=body.replace("그래픽 카드","gpu").replace("그래픽카드","gpu")
        .replace("graphics card","gpu").replace("vram","gpu memory").replace("메모리","memory")
        .replace("용량","memory").replace("오류","error").replace("에러","error")
        .replace("백업","backup").replace("복원","restore").replace("복구","restore")
        .replace("권한","permission").replace("거부","denied");
    if s.contains("gpu"){
        s=s.replace("out of memory","memory 부족").replace("gpu oom","gpu memory 부족")
            .replace("memory 문제","memory 부족").replace("memory issue","memory 부족");
    }
    s
}
