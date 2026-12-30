use super::*;
pub fn run(job:&Job,pdf:&Path)->Result<(V,String),Error>{
    let tmp=tempfile::tempdir()?;
    let dir=tmp.path();
    let result=python(job).arg(include_str!("extract.py")).arg(pdf).arg(dir).arg(job.pages.to_string()).output()?;
    if !result.status.success(){return Err("PDF extraction failed (check PyMuPDF)".into())}
    let pages:usize=std::str::from_utf8(&result.stdout)?.trim().parse()?;
    if pages==0{return Err("empty PDF".into())}
    let images:Vec<_>=(1..=pages.min(job.pages)).map(|i|dir.join(format!("p{i:02}.png"))).collect();
    let count=images.len();
    eprintln!("[gpt-review] {pages} pages, {count} page images");
    let part=if pages>count{format!(" for pages 1-{count} of {pages}")}else{String::new()};
    let text=fs::read_to_string(dir.join("paper.txt"))?;
    let prompt=include_str!("review.txt").replace("@PAGES@",&part)+&job.venue()+"\n--- paper.txt ---\n"+&text;
    if job.dry{return Ok((V::Null,String::new()))}
    let now=std::time::Instant::now();
    let answer=model::ask(job,dir,&prompt,&images)?;
    let secs=now.elapsed().as_secs();
    let verdict=parse(&answer);
    let body=format!("{pages} pages · {secs}s\n- Reviewer: ChatGPT via Codex CLI (read-only). Check every item against the paper, data and literature.\n\n{answer}\n");
    Ok((verdict,body))
}
fn parse(answer:&str)->V{
    const LEVELS:[&str;7]=["strong reject","reject","weak reject","borderline","weak accept","accept","strong accept"];
    if let Some((_,line))=answer.rsplit_once("VERDICT_JSON:"){
        if let Ok(v)=serde_json::from_str::<V>(line.trim().lines().next().unwrap_or("")){
            let i=rank::review_rank(v["recommendation"].as_str().unwrap_or("").into());
            if i>=0{return json!({"recommendation":LEVELS[i as usize],"confidence":v["confidence"],"major_issues":v["major_issues"]})}
        }
    }
    let label=regex::Regex::new(r"(?im)^.*?(?:recommendation|추천|판정|권고)[^:：\n]*[:：](.*)$").unwrap();
    for m in label.captures_iter(answer){
        let i=rank::review_rank(m[1].replace(['*','_','`','#'],""));
        if i>=0{return json!({"recommendation":LEVELS[i as usize],"parsed_from":"text"})}
    }
    json!({"recommendation":null,"error":"verdict not found in the answer"})
}
