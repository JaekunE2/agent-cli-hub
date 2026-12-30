use super::*;
use std::collections::BTreeSet;
mod resources;
pub(super) use resources::assign;
#[derive(Default)]
pub(super) struct Details{
    by:HashMap<String,(usize,u64)>,ports:BTreeSet<u16>,hosts:BTreeSet<String>,
    browsers:usize,bytes:u64
}
impl Details{
    pub(super) fn add(&mut self,pid:u32,ram:u64,names:&HashMap<u32,String>,net:Option<&network::Snapshot>){
        if let Some(n)=net{
            if let Some(v)=n.ports.get(&pid){self.ports.extend(v)}
            if let Some(v)=n.hosts.get(&pid){self.hosts.extend(v.iter().cloned())}
        }
        let Some(name)=names.get(&pid).map(|s|s.to_ascii_lowercase())else{return};
        let label=name.strip_suffix(".exe").unwrap_or(&name);
        let entry=self.by.entry(label.to_owned()).or_default();
        entry.0+=1;
        entry.1+=ram;
        if matches!(label,"chrome"|"chrome-headless-shell"|"headless_shell"|"node"|"firefox"|"msedge"|"chromium")&&
            resources::image(pid).is_some_and(|p|p.contains("/ms-playwright/")||p.contains("/playwright/driver/")){
            self.browsers+=1;self.bytes+=ram;
        }
    }
    pub(super) fn attach(self,out:&mut V){
        let mut top=self.by.into_iter().collect::<Vec<_>>();
        top.sort_by(|a,b|b.1.1.cmp(&a.1.1).then(a.0.cmp(&b.0)));
        out["topProcs"]=V::Array(top.into_iter().take(3).map(|(name,(count,ram))|
            json!({"name":name,"count":count,"ramBytes":ram})).collect());
        out["netListenPorts"]=json!(self.ports.into_iter().take(6).collect::<Vec<_>>());
        out["remoteHosts"]=json!(self.hosts);
        out["playwrightProcs"]=self.browsers.into();
        out["playwrightRamBytes"]=self.bytes.into();
    }
}
