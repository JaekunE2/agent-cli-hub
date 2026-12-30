use super::*;
pub fn commit(job:&Job,mut data:V,body:String)->Result<(),Error>{
    let dir=job.root.join("research/reviews");
    fs::create_dir_all(&dir)?;
    let (prefix,title)=if job.bench{("benchmark_r","채택 논문 블라인드 비교")}else{("gpt_review_r","ChatGPT external review")};
    let mut latest=0;
    for f in fs::read_dir(&dir)?{
        let path=f?.path();
        if let Some(n)=path.file_stem().and_then(|s|s.to_str()).and_then(|s|s.strip_prefix(prefix)).and_then(|s|s.parse::<u64>().ok()){
            latest=latest.max(n);
        }
    }
    let round=job.round.unwrap_or(latest.checked_add(1).ok_or("invalid round")?);
    let md=dir.join(format!("{prefix}{round}.md"));
    let result=md.with_extension("json");
    if result.exists()||md.exists(){return Err("round already exists".into())}
    let at=chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true);
    data["round"]=json!(round);
    data["at"]=json!(at);
    let file=job.pdf.strip_prefix(&job.root).unwrap_or(&job.pdf);
    let text=format!("# {title} — round {round}\n\n- PDF: `{}` (sha256 {}) · {at} · {body}",file.display(),data["pdf_sha"].as_str().unwrap());
    let mut report=tempfile::NamedTempFile::new_in(&dir)?;
    report.write_all(text.as_bytes())?;
    let mut meta=tempfile::NamedTempFile::new_in(&dir)?;
    meta.write_all(&serde_json::to_vec_pretty(&data)?)?;
    report.persist_noclobber(&md)?;
    meta.persist_noclobber(result)?;
    println!("{}",md.display());
    if job.bench{println!("worst {} · passed {}",data["worst_rank"],data["passed"])}
    else{println!("recommendation: {}",data["recommendation"])}
    Ok(())
}
