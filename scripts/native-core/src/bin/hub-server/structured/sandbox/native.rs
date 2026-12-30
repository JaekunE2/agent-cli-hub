use super::*;
use std::{io::Read,process::{Command,Stdio}};
mod transport;
mod probe;
mod display;
pub use display::start;
pub struct Windows;
pub fn exe(name:&str)->Option<PathBuf>{
    if !cfg!(windows){return None}
    let root=PathBuf::from(std::env::var_os("SystemRoot")?);
    if !root.is_absolute(){return None}
    for sub in ["System32","Sysnative"]{
        let p=root.join(sub).join(name);
        if crate::history::files::plain(&p).is_some_and(|m|m.is_file()){return Some(p)}
    }
    if name!="wsb.exe"{return None}
    let p=PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("Microsoft/WindowsApps/wsb.exe");
    (p.is_absolute() && p.is_file()).then_some(p)
}
fn active(v:&V)->Result<Vec<String>>{
    let mut list=vec![];
    for row in v["WindowsSandboxEnvironments"].as_array().ok_or(UNAVAILABLE)?{
        let id=text(&row["Id"]);
        if !profile::valid(id){return Err(UNAVAILABLE)}
        let id=id.to_ascii_lowercase();
        if !text(&row["Status"]).eq_ignore_ascii_case("stopped") && !list.contains(&id){
            list.push(id)
        }
    }
    Ok(list)
}
impl Runtime for Windows{
    fn available(&self)->bool{exe("wsb.exe").is_some()}
    fn list(&self)->Result<Vec<String>>{
        active(&transport::json(&transport::call(&["list","--raw"],8)?)?)
    }
    fn start(&self,id:&str,xml:&str)->Result<()>{
        transport::call(&["start","--id",id,"--config",xml,"--raw"],90).map(drop)
    }
    fn stop(&self,id:&str)->Result<()>{
        transport::call(&["stop","--id",id,"--raw"],20).map(drop)
    }
    fn connect(&self,id:&str)->Result<()>{
        transport::connect(id)
    }
    fn probe(&self,id:&str)->Result<u64>{probe::run(id)}
}
#[test]
fn validates_runtime_list(){
    let id="00000000-aabb-ccdd-eeff-123456789abc";
    let r=json!({"WindowsSandboxEnvironments":[{"Id":id.to_uppercase()},{"Id":id},{"Id":id,"Status":"Stopped"}]});
    assert_eq!(active(&r).unwrap(),vec![id]);
    assert!(active(&json!({"WindowsSandboxEnvironments":[{"Id":"wrong"}]})).is_err());
    assert!(active(&json!({})).is_err());
}
