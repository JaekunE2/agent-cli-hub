use super::*;
use crate::sessions::disk::File;
use std::path::PathBuf;
pub(super) fn validate(s:&V)->Option<V>{
    let endpoint=s["endpoint"].as_str().filter(|s|s.len()<=3072)?;
    let u=reqwest::Url::parse(endpoint).ok()?;
    let host=u.host_str()?;
    if u.scheme()!="https"||!u.username().is_empty()||u.password().is_some()||u.port().is_some()||
        u.fragment().is_some()||u.path()=="/"||u.as_str()!=endpoint{return None}
    if !matches!(host,"fcm.googleapis.com"|"web.push.apple.com")&&
        !host.ends_with(".push.services.mozilla.com")&&!host.ends_with(".notify.windows.com"){return None}
    wire::key::<16>(&s["keys"]["auth"])?;
    wire::peer(s)?;
    Some(json!({"endpoint":endpoint,"keys":{"auth":s["keys"]["auth"],"p256dh":s["keys"]["p256dh"]}}))
}
pub(super) struct Saved{
    file:File,path:PathBuf,pub(super) devices:Vec<V>,pub(super) raw:V,
    pub(super) grants:replies::Grants
}
impl Saved{
    pub(super) fn load(path:PathBuf)->Option<(Self,wire::Identity)>{
        let file=File::open(&path).ok()?;
        let data=file.read().ok()?;
        let signer=wire::Identity::open(data.as_ref().map(|v|&v["key"]))?;
        let raw=data.unwrap_or_else(||json!({"devices":[],"key":signer.jwk()}));
        let devices=raw["devices"].as_array()?.iter().filter_map(validate).collect();
        Some((Self{file,path,devices,raw,grants:Default::default()},signer))
    }
    pub(super) fn change(&mut self,sub:&V,add:bool)->Option<()>{
        let mut next=self.raw.clone();
        let list=next["devices"].as_array_mut()?;
        list.retain(|d|d["endpoint"]!=sub["endpoint"]);
        if add{list.push(sub.clone())}
        self.file.save(&next).ok()?;
        let file=File::open(&self.path).ok()?;
        if file.read().ok()??!=next{return None}
        self.grants.remove(sub);
        self.devices.retain(|d|d["endpoint"]!=sub["endpoint"]);
        if add{self.devices.push(sub.clone())}
        self.raw=next;
        self.file=file;
        Some(())
    }
}
