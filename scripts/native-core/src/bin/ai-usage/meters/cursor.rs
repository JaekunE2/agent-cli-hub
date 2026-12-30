use super::*;
fn dollars(v:&V)->String{
    let cents=num(v).unwrap_or_default().round().max(0.) as u64;
    format!("${}.{:02}",grouped((cents/100) as f64),cents%100)
}
pub fn report(u:&V,b:&V,email:&V,legacy:&V,en:bool)->V{
    let at=&u["billingCycleEnd"];
    let mut meters=vec![];
    let ind=&u["individualUsage"];
    let p=&ind["plan"];
    if p["enabled"]==true{
        let x=&p["breakdown"];
        let mut detail=lang(en,"포함 ","Included ")+&dollars(x.get("included").unwrap_or(&p["limit"]));
        if num(&x["bonus"]).is_some_and(|n|n!=0.){detail+=&(lang(en," · 보너스 "," · Bonus ")+&dollars(&x["bonus"]))}
        meters.push(json!({"name":lang(en,"전체 포함 사용량","Total included usage"),"headline":true,
            "resetsAt":at,"detail":detail,"usedPercent":num(&p["totalPercentUsed"]).map(pct)}));
        for (k,name) in [("autoPercentUsed",lang(en,"Auto 모델","Auto model")),("apiPercentUsed",lang(en,"지정 모델 (API 요금)","Selected model (API pricing)"))]{
            if let Some(v)=num(&p[k]){
                let mut m=json!({"name":name,"usedPercent":pct(v),"resetsAt":at});
                if k=="apiPercentUsed"{m["detail"]=json!(format!("{} / {}",dollars(&p["used"]),dollars(&p["limit"])))}
                meters.push(m)
            }
        }
    }
    for (od,name,team) in [(&ind["onDemand"],lang(en,"온디맨드","On-demand"),false),
        (&u["teamUsage"]["onDemand"],lang(en,"팀 온디맨드","Team on-demand"),true)]{
        if od["enabled"]!=true{continue}
        let used=dollars(&od["used"]);
        if let Some(max)=num(&od["limit"]).filter(|&v|v>0.){
            meters.push(json!({"name":name,"resetsAt":at,"usedPercent":num(&od["used"]).map(|n|pct(n/max*100.)),
                "detail":format!("{used} / {}",dollars(&od["limit"]))}))
        }else if !team{
            meters.push(json!({"name":name,"usedPercent":null,"detail":used+&lang(en," 사용 (한도 없음)"," used (no limit)")}))
        }
    }
    finish::card(meters,u,b,email,legacy,en)
}
mod finish;
