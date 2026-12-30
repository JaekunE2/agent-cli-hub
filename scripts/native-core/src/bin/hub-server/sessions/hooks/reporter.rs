use super::*;
use std::io::{self,Read,IsTerminal};

pub(crate) async fn report()->io::Result<()>{
    let (Ok(dir),Ok(tid))=(std::env::var("ACH_HOOK_DIR"),std::env::var("ACH_TERM_ID"))else{return Ok(())};
    if io::stdin().is_terminal(){return Ok(())}
    let Ok(dir)=files::absolute(&dir)else{return Ok(())};
    let mut buf=Vec::new();
    io::stdin().lock().take(524289).read_to_end(&mut buf)?;
    if buf.len()>524288{return Ok(())}
    let Ok(v)=serde_json::from_slice::<V>(&buf)else{return Ok(())};
    if !matches!(text(&v["hook_event_name"]),"PreToolUse"|"PostToolUse"|"PostToolUseFailure"){return Ok(())}
    let Ok(e)=entry::parse(&v,&tid,text(&v["session_id"]),"")else{return Ok(())};
    journal::append(&dir,&e).map_err(|_|io::Error::other("Tool activity unavailable"))?;
    #[cfg(windows)]feed::signal(&e).await;
    Ok(())
}
