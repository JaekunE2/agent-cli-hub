use super::*;
mod paper;
mod ranking;
pub fn run(job:&Job,pdf:&Path)->Result<(V,String),Error>{
    let papers=paper::load(job,pdf)?;
    if job.dry{
        for (id,text) in papers{println!("{}: {} chars → starts: {:?}",id,text.chars().count(),text.chars().take(90).collect::<String>())}
        return Ok((V::Null,String::new()))
    }
    let n=papers.len();
    let prompt=include_str!("benchmark.txt").replace("@COUNT@",&n.to_string()).replace("@LAST@",&ranking::label(n-1))+&job.venue();
    let mut order:Vec<_>=(0..n).collect();
    let mut results=vec![];
    let mut ranks=vec![];
    let mut body=String::new();
    let mut valid=true;
    for k in 1..=job.runs{
        let tmp=tempfile::tempdir()?;
        ranking::shuffle(&mut order)?;
        let mut text=String::new();
        let mut labels=Vec::new();
        for (i,&index) in order.iter().enumerate(){
            let l=ranking::label(i);
            labels.push(json!({"label":l,"paper":papers[index].0}));
            text+=&format!("\n\n==================== PAPER {l} ====================\n{}",papers[index].1);
        }
        eprintln!("[venue-benchmark] run {k}/{}: {n} papers",job.runs);
        let answer=model::ask(job,tmp.path(),&format!("{prompt}\n{text}"),&[])?;
        let ours=ranking::label(order.iter().position(|&id|id==0).unwrap());
        let (row,rank,summary)=ranking::parse(k,&answer,&ours,labels);
        valid&=rank.is_some();
        ranks.push(rank.unwrap_or(n));
        results.push(row);
        body+=&format!("\n\n## Run {k}\n{summary}\n\n{answer}\n");
    }
    let worst=*ranks.iter().max().unwrap();
    let mean=ranks.iter().sum::<usize>() as f64/ranks.len() as f64;
    let passed=valid&&worst<=job.limit;
    let result=json!({"accepted":papers.iter().skip(1).map(|p|&p.0).collect::<Vec<_>>(),
        "n_papers":n,"runs":results,"worst_rank":worst,"mean_rank":mean,
        "pass_rank":job.limit,"passed":passed,"valid_ranking":valid});
    let state=if passed{"통과"}else{"미달"};
    Ok((result,format!("비교 대상 {}편 · 순위 {ranks:?} / {n}편 → 최저 {worst}위 (기준 {}위 이내) → **{state}**\n- ChatGPT via Codex CLI (read-only). 참고용 평가입니다.{body}",n-1,job.limit)))
}
