use super::*;
use std::time::Instant;

#[test]
fn unicode_term_boundaries_match_the_original(){
    let original=regex::Regex::new(r"[\p{L}\p{N}._-]{2,50}").unwrap();
    for n in 0..=103{
        let mut text="F한3._-Ⅷ𐐀".chars().cycle().take(n).collect::<String>();
        text.push_str(" x ! B ._ -._ 한글123 · A 📝 Ⅷ¾ e\u{301}q");
        let lower=text.to_lowercase();
        let old=original.find_iter(&lower).map(|v|v.as_str()).collect::<Vec<_>>();
        assert_eq!(runs(&lower).collect::<Vec<_>>(),old,"length {n}");
    }
    assert_eq!(terms("x 작업 Team TEAM a 서울에서 ._- 1"),["team","서울","._-"]);
}

// CPU-only comparison. The concept vector branch is never used for real requests.
#[test]
fn compare_synonyms(){
    let docs=["gpu 메모리 부족","backup restore","permission denied","에러 복구","cpu 용량 부족"];
    let cases=[("GPU 메모리 부족",Some(0)),("그래픽카드 용량 문제",Some(0)),("GPU OOM",Some(0)),
        ("백업 복원",Some(1)),("권한 거부",Some(2)),("오류 복구",Some(3)),("cpu 용량 부족",Some(4)),
        ("디스크 용량 부족",None),("그래픽카드 교체",None),("권한 요청",None)];
    let _=terms(cases[0].0);
    for mode in 0..3{
        let start=Instant::now();
        let mut hit=0;
        let mut fp=0;
        for _ in 0..100{
            for (q,wanted) in cases{
                let words=terms(q);
                let retry=if mode==0{vec![]}else{fallback(&words)};
                let best=docs.iter().enumerate().filter_map(|(index,body)|{
                    let score=if mode<2{
                        if matches(body,&words,&retry)?{100}else{90}
                    }else{
                        let concepts=fallback(&terms(body));
                        if concepts.is_empty()||retry.is_empty(){return None}
                        let n=concepts.iter().filter(|s|retry.contains(*s)).count();
                        // Cosine on binary concept features, with a permissive threshold.
                        let cosine=n as f64/((concepts.len()*retry.len())as f64).sqrt();
                        if cosine<0.65{return None}
                        (cosine*100.) as i32
                    };
                    Some((score,index))
                }).max().map(|(_,i)|i);
                if best.is_some()&&wanted==best{hit+=1}
                if best.is_some()&&wanted!=best{fp+=1}
            }
        }
        eprintln!("{} top1={}/7 fp={}/10 us/query={:.2}",["exact","alias","cosine"][mode],
            hit/100,fp/100,start.elapsed().as_micros() as f64/1000.);
        if mode==1{assert_eq!((hit,fp),(700,0))}
    }
}
