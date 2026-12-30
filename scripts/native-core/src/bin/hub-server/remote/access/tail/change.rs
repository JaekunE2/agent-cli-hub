use super::*;
use Route::*;
fn replace(host:&str,port:u16,public:bool,expected:Route,wanted:Route)->Result<()>{
    if name()?!=host||inspect(&config(public)?,host,port,public)!=expected{return Err(CHANGED)}
    let mode=if public{"funnel"}else{"serve"};
    let flag=format!("--https={port}");
    match (expected,wanted){
        (Own|Legacy,Free)=>{command(&[mode,&flag,"off"])?;}
        (Free,Own|Legacy)=>{
            let dest=if wanted==Legacy{7777}else if public{BRIDGE}else{PRIVATE};
            command(&[mode,"--bg",&flag,&format!("http://127.0.0.1:{dest}")])?;
        }
        _=>return Err(SHARED),
    }
    if inspect(&config(public)?,host,port,public)!=wanted{return Err(OFFLINE)}
    Ok(())
}
pub(in crate::remote::access) fn apply(host:&str,before:u16,after:u16,public:bool,
    save:impl FnOnce()->Result<()>)->Result<()>{
    let initial=config(public)?;
    let check=|p|if p==0{Free}else{inspect(&initial,host,p,public)};
    let (old,new)=(check(before),check(after));
    if old==Shared||new==Shared||before!=after&&new==Legacy{return Err(SHARED)}
    let mut undo=vec![];
    let mut step=|p,a,b|{
        undo.push((p,b,a));
        replace(host,p,public,a,b)
    };
    let result=(||{
        if new==Legacy{step(after,Legacy,Free)?}
        if after!=0&&new!=Own{step(after,Free,Own)?}
        if before!=0&&before!=after&&old!=Free{step(before,old,Free)?}
        save()
    })();
    if result.is_err(){
        for (p,a,b) in undo.into_iter().rev(){let _=replace(host,p,public,a,b);}
    }
    result
}
