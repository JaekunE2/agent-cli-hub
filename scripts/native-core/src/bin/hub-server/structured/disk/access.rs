use super::*;
use crate::history::policy;

// Streaming checks need only these two cached lists, not a rebuilt map of
// every project owner and branch on each request.
pub(super) fn check(id:&str)->Result<()>{
    if !valid_id(id){return Err(MISSING)}
    let projects=policy::load("data/projects.json").ok_or(IO)?;
    let archived=policy::load("data/session-archive.json").ok_or(IO)?;
    for source in [&projects["hidden"],&*archived]{
        if source.is_null(){continue}
        for row in source.as_array().ok_or(IO)?{
            if row.as_str().ok_or(IO)?==id{return Err(MISSING)}
        }
    }
    Ok(())
}
