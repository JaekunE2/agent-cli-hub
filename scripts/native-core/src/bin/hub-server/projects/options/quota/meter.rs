use super::*;

#[derive(Default)]
pub(in crate::projects::options) struct Meter{
    pub five:Option<f64>,pub weekly:Option<f64>,
    pub blocked:bool,pub failed:bool,pub credits:bool
}
impl Meter{
    pub fn used(&self)->Option<f64>{
        self.five.into_iter().chain(self.weekly).reduce(f64::max)
    }
    pub fn limited(&self)->bool{self.blocked||self.used()==Some(100.)}
}
pub(super) fn read(data:&V,model:&str)->Meter{
    let mut result=Meter{blocked:data["limited"]==true,failed:data["ok"]==false,
        credits:data["credits"]==true,..Meter::default()};
    if result.failed{return result}
    for m in list(&data["meters"]){
        let Some(p)=pct(&m["usedPercent"])else{continue};
        let name=s(&m["name"]).to_ascii_lowercase();
        if ["opus","sonnet"].iter().any(|key|name.contains(key)&&!model.contains(key)){continue}
        let target=if ["5시간","5-hour","5h"].iter().any(|k|name.contains(k)){
            &mut result.five
        }else if ["주간","weekly","7d"].iter().any(|k|name.contains(k)){
            &mut result.weekly
        }else{continue};
        *target=Some(p.max(target.unwrap_or(0.)));
    }
    result
}
