use super::*;
mod runner;
mod stage;
mod fetch;
const BASE:&str=r#"import os,sys,json,pathlib,shutil,tempfile,zipfile
from pathlib import Path
os.umask(0o077)
x=json.loads(sys.stdin.buffer.readline(262144))
def expand(p):
 if p=="$HOME" or p.startswith("$HOME/"):p="~"+p[5:]
 return os.path.expanduser(p)
def safe(p):
 p=Path(expand(p)).absolute()
 if p!=p.resolve():raise ValueError("unsafe path")
 return p
home=Path.home()
job=home/".cache"/"ccd-gpu"/x["id"]
"#;
fn invoke(s:&V,code:&str,v:&V,file:Option<fs::File>,down:bool)->Result<fs::File>{
    if !valid_id(text(&v["id"])){return Err(REJECT)}
    let python=ssh::quote(&format!("{BASE}{code}"));
    let cmd=format!("{}; exec python3 -I -B -c {python}",probe::path(s));
    ssh::send(s,&slurm::wrap(s,text(&v["node"]),&cmd)?,v,file,down)
}
pub(crate) fn call(s:&V,code:&str,v:&V,file:Option<fs::File>)->Result<V>{
    let f=invoke(s,code,v,file,false)?;
    let data:V=serde_json::from_reader(f).map_err(|_|IO)?;
    if data["ok"]!=true{return Err(IO)}
    Ok(data)
}
pub(super) fn fetch(s:&V,plan:&V)->Result<fs::File>{
    let v=json!({"id":plan["id"],"node":plan["node"],"work":plan["workdir"],"dirs":plan["dirs"]});
    invoke(s,fetch::READ,&v,None,true)
}
pub(crate) use runner::{START,POLL};
pub(crate) use stage::{SETUP,CLEAN};
