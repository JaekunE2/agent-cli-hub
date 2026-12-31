use crate::{check,plain,portable,Error};
use serde_json::{Value as V,json};
use std::{fs,io::{self,Write},path::{Path,PathBuf}};
mod plan;
mod gpu;
mod google;
mod publish;
mod scan;
mod vault;

struct Plan<'a>{
    source:&'a Path,target:&'a Path,
    files:Vec<(PathBuf,Vec<u8>)>,
    report:Vec<String>,bytes:usize,
}
pub fn run(source:&Path,target:&Path,keys:&str)->Result<(),Error>{
    check(source)?;
    check(target)?;
    let (a,b)=(source.canonicalize()?,target.canonicalize()?);
    if a.starts_with(&b)||b.starts_with(&a)||plain(&target.join(".import-pending"))?.is_some(){
        return Err(Error::Used)
    }
    let mut plan=Plan{source,target,files:vec![],report:vec![],bytes:0};
    for key in keys.split(','){
        plan.scan(key)?;
    }
    // No paths, account identifiers or source values cross the preview channel.
    println!("{}",json!({"summary":plan.report.join("\n"),"files":plan.files.len()}));
    io::stdout().flush()?;
    if !plan.files.is_empty(){
        let mut reply=String::new();
        io::stdin().read_line(&mut reply)?;
        if reply.trim()=="APPLY"{publish::apply(target,plan.files)?;}
    }
    Ok(())
}
