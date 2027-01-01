use super::*;
mod agy;
mod feed;
mod swap;
pub(crate) use swap::observe_swap;
mod meter;
#[cfg(test)] mod tests;
pub(crate) use feed::observe_usage;
use meter::Meter;

fn recent(at:&str)->bool{
    chrono::DateTime::parse_from_rfc3339(at).is_ok_and(|t|
        (0..300_000).contains(&crate::usage::millis().saturating_sub(t.timestamp_millis())))
}
fn pct(v:&V)->Option<f64>{v.as_f64().filter(|n|(0.0..=100.0).contains(n))}

pub(super) struct Report{data:std::sync::Arc<V>,agy:bool}
impl Report{
    pub(super) fn describe(&self,row:&mut V){
        if self.agy{return}
        if self.data["label"].is_string()&&(row["default"]==true||row["id"]=="default"||row["label"]==row["id"]||s(&row["label"]).contains(" 계정 ")){
            row["label"]=self.data["label"].clone()
        }
        if !s(&self.data["plan"]).is_empty(){row["plan"]=self.data["plan"].clone()}
    }
    pub(super) fn meter(&self,model:&str)->Option<Meter>{
        if self.agy{return agy::read(&self.data,model)}
        Some(meter::read(&self.data,model))
    }
}
pub(super) struct Snapshot(Vec<std::sync::Arc<V>>);
pub(super) fn snapshot()->Snapshot{Snapshot(feed::snapshot())}
impl Snapshot{
pub(super) fn lookup(&self,agent:&str,id:&str)->Option<Report>{
    let default=matches!(id,""|"default")||id==format!("__cli__:{agent}");
    let agy=agent=="agy"&&(default||id.starts_with("agyswap:"));
    let data=if agy&&default{agy::cached()?}else if agy{swap::get(id)?}else{feed::get(&self.0,agent,id,default)?};
    Some(Report{data,agy})
}
}
impl Report{
    pub(super) fn same(&self,other:&Self)->bool{
        !self.agy&&!other.agy&&self.data["alias"].is_u64()&&self.data["alias"]==other.data["alias"]
    }
}
mod choice;
pub(crate) use choice::{decorate,unique};
pub(super) fn constrain(agent:&str,id:&str,options:&mut Vec<String>)->V{
    let mut out=json!({});
    let Some(report)=snapshot().lookup(agent,id)else{return out};
    if agent=="agy"&&!report.agy{return out}
    options.retain(|pair|{
        let Some((model,_))=pair.split_once('@')else{return true};
        let Some(m)=report.meter(model)else{return true};
        if m.failed{return true}
        if m.limited(){return m.credits}
        if let Some(used)=m.used(){out[model]=json!((100.0-used).ceil() as u8)}
        true
    });
    out
}
