use super::*;
pub(crate) fn project(root:&Path,token:&str)->Result<Scan,String>{
    let mut scan=Scan{project:true,..Default::default()};
    scan.walk(root,root,0,token)?;
    Ok(scan)
}
pub(crate) fn recall(cfg:&Config,token:&str)->Output{
    if cfg.external{return external::scan(&cfg.root,token,false)}
    if !files::directory(&cfg.root)?{return Ok(json!([]))}
    let mut scan=Scan{recall:true,..Default::default()};
    scan.walk(&cfg.root,&cfg.root,0,token)?;
    sources::inspect(&mut scan.pages);
    Ok(Value::Array(scan.pages))
}
