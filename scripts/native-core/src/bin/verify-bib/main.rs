use serde_json::{json,Value as V};
use std::{fs,io::Write,path::{Path,PathBuf},process::ExitCode,time::Duration};
use tokio::time::sleep;
type Error=Box<dyn std::error::Error>;
mod input;
mod net;
mod verify;
mod output;
#[cfg(test)]mod tests;

#[tokio::main(flavor="current_thread")]
async fn main()->ExitCode{
    match run().await{
        Ok(true)=>ExitCode::SUCCESS,
        Ok(false)=>ExitCode::FAILURE,
        Err(e)=>{eprintln!("verify-bib: {e}");ExitCode::from(2)}
    }
}
async fn run()->Result<bool,Error>{
    let mut args=std::env::args_os().skip(1);
    let file=PathBuf::from(args.next().ok_or("usage: verify-bib refs.bib [--json file] [--abstracts dir]")?);
    let (mut report,mut dir)=(None,None);
    while let Some(opt)=args.next(){
        let path=PathBuf::from(args.next().ok_or("missing option value")?);
        if opt=="--json"&&report.is_none(){report=Some(path)}
        else if opt=="--abstracts"&&dir.is_none(){dir=Some(path)}
        else{return Err("invalid or duplicate option".into())}
    }
    let entries=input::parse(&fs::read_to_string(&file)?,dir.is_some())?;
    if let Some(path)=&dir{fs::create_dir_all(path)?}
    let source=file.canonicalize()?;
    if report.as_ref().and_then(|p|p.canonicalize().ok()).as_ref()==Some(&source){
        return Err("report would overwrite input".into())
    }
    let client=reqwest::Client::builder().https_only(true)
        .user_agent("research-harness-verify-bib/1.0").timeout(Duration::from_secs(20)).build()?;
    let mut rows=Vec::new();
    for e in entries{
        if !rows.is_empty(){sleep(Duration::from_millis(1100)).await}
        let row=verify::check(&e,&client).await;
        rows.push(output::emit(row,dir.as_deref(),&source)?);
    }
    let bad:Vec<_>=rows.iter().filter(|r|r["ok"]!=true).map(|r|r["key"].as_str().unwrap()).collect();
    print!("\n{}/{} verified",rows.len()-bad.len(),rows.len());
    if !bad.is_empty(){print!(" · UNVERIFIED: {}",bad.join(", "))}
    println!();
    if let Some(path)=report{
        let now=chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true);
        output::save(&path,&serde_json::to_vec_pretty(&json!({"checkedAt":now,"results":rows}))?)?;
    }
    Ok(bad.is_empty())
}
