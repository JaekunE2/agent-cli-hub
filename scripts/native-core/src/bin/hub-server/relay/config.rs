use super::{Value,json};
use crate::{settings::check,auth::random};
use std::{env,fs,io::Write,path::PathBuf};
#[derive(Clone)]
pub(super) struct Config{
    pub base:String,pub id:String,pub secret:String,pub enabled:bool,
    saved:Value,
}
pub(super) fn dir()->Option<PathBuf>{
    let home=env::var_os("USERPROFILE").or_else(||env::var_os("HOME"))?;
    let d=PathBuf::from(home).join(".agent-cli-hub");
    check(&d,true).ok()?;
    d.is_absolute().then_some(d)
}
pub(super) fn read(name:&str)->Option<Value>{
    let file=dir()?.join(name);
    if !check(&file,false).ok()?{return Some(Value::Null)}
    let raw=fs::read_to_string(file).ok()?;
    let value:Value=serde_json::from_str(raw.trim_start_matches('\u{feff}')).ok()?;
    value.is_object().then_some(value)
}
pub fn endpoint(raw:&str)->Option<String>{
    let s=raw.trim();
    if s.is_empty(){return Some(String::new())}
    if s.len()>1024||s.contains(['?','#','\\'])||s.chars().any(char::is_control){return None}
    let u=reqwest::Url::parse(s).ok()?;
    if u.password().is_some()||!u.username().is_empty(){return None}
    let local=matches!(u.host_str()?,"127.0.0.1"|"localhost"|"[::1]");
    (u.scheme()=="https"||local&&u.scheme()=="http").then(||u.as_str().trim_end_matches('/').into())
}
const FILE:&str="chbook-relay.json";
impl Config{
    pub fn load()->Option<Self>{
        if env::var("CCD_NATIVE_RELAY").as_deref()!=Ok("1"){return None}
        let saved=read(FILE)?;
        let enabled=if saved.is_null(){false}else{saved["enabled"].as_bool()?};
        let base=endpoint(saved["relayUrl"].as_str().unwrap_or(""))?;
        let id=match saved["hubId"].as_str().filter(|s|!s.is_empty()){
            Some(s)=>s.to_string(),
            None=>read("chbook.json")?["hubId"].as_str().unwrap_or("").into()
        };
        let secret=saved["secret"].as_str().unwrap_or("").to_string();
        if !id.is_empty()&&!super::board::settings::valid(&json!(id)){return None}
        if enabled&&(secret.len()<32||base.is_empty()||id.is_empty()){return None}
        Some(Self{base,id,secret,enabled,saved})
    }
    pub fn change(&self,enabled:bool,base:String)->Option<Self>{
        if read(FILE)?!=self.saved{return None}
        let mut c=self.clone();
        if base!=c.base||c.secret.len()<32{c.secret=random().ok()?}
        if c.id.is_empty(){
            let board=read("chbook.json")?;
            let id=&board["hubId"];
            c.id=if super::board::settings::valid(id){id.as_str()?.into()}
                else if id.is_null(){super::board::settings::id()?}else{return None};
        }
        c.enabled=enabled;
        c.base=base;
        Some(c)
    }
    pub fn save(mut self)->Option<Self>{
        let d=dir()?;
        fs::create_dir_all(&d).ok()?;
        let mut tmp=tempfile::NamedTempFile::new_in(&d).ok()?;
        let mut value=self.saved.clone();
        value["enabled"]=json!(self.enabled);
        value["relayUrl"]=json!(self.base);
        value["hubId"]=json!(self.id);
        value["secret"]=json!(self.secret);
        tmp.write_all(value.to_string().as_bytes()).ok()?;
        if read(FILE)?!=self.saved{return None}
        if self.saved.is_null(){tmp.persist_noclobber(d.join(FILE)).ok()?}
        else{tmp.persist(d.join(FILE)).ok()?};
        self.saved=value;
        Some(self)
    }
}

#[test]
fn phone_link_requires_an_enabled_online_https_relay(){
    use super::{Arc,AtomicBool,Control,Running};
    let control=Control::default();
    assert!(control.phone_link().is_none());
    for (enabled,online,base,allowed) in [
        (false,true,"https://relay.invalid",false),
        (true,false,"https://relay.invalid",false),
        (true,true,"http://127.0.0.1",false),
        (true,true,"https://relay.invalid",true),
    ]{
        let cfg=Config{base:base.into(),id:"chb-demo-1234".into(),secret:"synthetic-secret".into(),enabled,saved:Value::Null};
        *control.current.lock().unwrap()=Some(Running{cfg:Arc::new(cfg),online:Arc::new(AtomicBool::new(online)),task:None});
        let candidate=control.phone_link();
        assert_eq!(candidate.is_some(),allowed);
        if let Some(v)=candidate{
            assert_eq!(v["fixedUrl"],"https://relay.invalid/h/chb-demo-1234/");
            assert_eq!(v["qr"],super::qr_image(v["fixedUrl"].as_str().unwrap()).unwrap());
            assert!(!v.to_string().contains("synthetic-secret"));
        }
    }
}
