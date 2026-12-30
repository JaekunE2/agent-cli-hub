use serde_json::{json,Value as V};
use std::{env,fs,io::{self,Write},path::{Path,PathBuf},process::{Command,ExitCode,Stdio}};
type Error=Box<dyn std::error::Error>;
#[path="../../pdf.rs"] mod pdf;
#[path="../../rank.rs"] mod rank;
#[path="../../research_location/mod.rs"] mod research_location;
mod args;
mod model;
mod review;
mod benchmark;
mod save;
use args::Job;

fn main()->ExitCode{
    match run(){
        Ok(())=>ExitCode::SUCCESS,
        Err(e)=>{
            eprintln!("paper-review: {e}");
            if e.is::<model::Unavailable>(){ExitCode::from(2)}else{ExitCode::FAILURE}
        }
    }
}
fn run()->Result<(),Error>{
    let job=Job::parse()?;
    let private=tempfile::tempdir()?;
    let copy=private.path().join("main.pdf");
    fs::copy(&job.pdf,&copy)?;
    let sha=pdf::hash(&copy)?;
    let (mut data,body)=if job.bench{
        benchmark::run(&job,&copy)?
    }else{review::run(&job,&copy)?};
    if job.dry{return Ok(())}
    if pdf::hash(&job.pdf)?!=sha{return Err("PDF changed during review, rerun".into())}
    data["pdf_sha"]=json!(sha);
    save::commit(&job,data,body)
}
fn python(job:&Job)->Command{
    let py=env::var_os("CCD_PYTHON").filter(|v|!v.is_empty())
        .or_else(||job.hub["python"].as_str().filter(|s|!s.is_empty()).map(Into::into))
        .or_else(||{
            let base=PathBuf::from(env::var_os("LOCALAPPDATA")?).join("Programs/Python");
            let mut paths:Vec<_>=fs::read_dir(base).ok()?.flatten().map(|f|f.path().join("python.exe"))
                .filter(|p|p.is_file()).collect();
            paths.sort_by_key(|p|p.parent().and_then(Path::file_name).and_then(|n|n.to_str())
                .and_then(|n|n.strip_prefix("Python")).and_then(|n|n.parse::<u32>().ok()).unwrap_or(0));
            paths.pop().map(Into::into)
        }).unwrap_or_else(||"python".into());
    let mut cmd=Command::new(py);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.arg("-I").arg("-c");
    cmd
}
