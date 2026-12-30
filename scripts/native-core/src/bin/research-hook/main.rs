use chrono::{DateTime,SecondsFormat,Utc};
use serde_json::{json,Value as V};
use std::{env,fs,io::{self,Write},path::Path};
#[path="../../pdf.rs"] mod pdf;
#[path="../../research_state.rs"] mod research_state;
#[path="../../research_location/mod.rs"] mod research_location;
mod start;
mod stop;
mod gate;
mod reason;

fn read(path:&Path)->Option<V>{
    serde_json::from_str(fs::read_to_string(path).ok()?.trim_start_matches('\u{feff}')).ok()
}
fn iso(t:DateTime<Utc>)->String{ t.to_rfc3339_opts(SecondsFormat::Millis,true) }
fn strv<'a>(v:&'a V,d:&'a str)->&'a str{v.as_str().filter(|s|!s.is_empty()).unwrap_or(d)}
fn unread(r:&Path)->usize{
    fs::read_to_string(r.join("INBOX.md")).unwrap_or_default().lines()
        .filter(|s|s.starts_with("## ")&&s.trim_end().ends_with("(unread)")).count()
}
fn log(r:&Path,msg:&str){
    if let Ok(mut f)=fs::OpenOptions::new().create(true).append(true).open(r.join(".harness.log")){
        let _=writeln!(f,"{} {msg}",iso(Utc::now()));
    }
}
fn main()->io::Result<()>{
    let Ok(input)=serde_json::from_reader::<_,V>(io::stdin()) else{return Ok(())};
    let cwd=env::current_dir()?.join(strv(&input["cwd"],&env::var("CLAUDE_PROJECT_DIR").unwrap_or_default()));
    let Some(r)=cwd.ancestors().map(|d|d.join("research")).find(|r|r.join("state.json").is_file()) else{return Ok(())};
    let path=r.join("state.json");
    let Some(mut st)=read(&path).filter(V::is_object) else{return Ok(())};
    let before=st.clone();
    let sid=strv(&input["session_id"],"");
    let director=env::var("RESEARCH_ROLE").as_deref()==Ok("director")||(!sid.is_empty()&&st["director_session_id"]==sid);
    let out=match env::args().nth(1).as_deref(){
        Some("session-start")=>start::run(&r,&mut st,&input,director,sid),
        Some("stop-failure") if director=>start::failure(&r,&mut st,&input),
        Some("stop") if director=>stop::run(&r,&mut st,&input,sid)?,
        _=>return Ok(())
    };
    if before!=st&&!research_state::replace(&path,&before,&st)?{
        return Err(io::Error::other("research state changed during hook"))
    }
    print!("{out}");
    Ok(())
}
