use super::*;
mod sync;
mod output;
fn n(v:&V)->f64{v.as_f64().unwrap_or(0.)}
fn basis(s:&V)->f64{
    let prior=n(&s["priorUsd"]);
    let points=n(&s["weightPoints"]);
    if points<=0.{return prior}
    ((25.*prior+n(&s["weightedBudgetSum"]))/(25.+points)).clamp(prior*0.4,prior*2.5)
}
pub(super) fn apply(out:&mut V,s:&mut V,prior:f64,total:f64,seen:Option<(i64,f64,f64)>,local:i64){
    if s["version"]!=2||s["tier"]!=out["tier"]||s["priorUsd"].as_f64().is_some_and(|p|p!=prior){
        *s=json!({"version":2,"hasAnchor":false,"cycleCostUsd":0,"pendingCostUsd":0,"pendingPoints":0,
            "weightedBudgetSum":0,"weightPoints":0,"tier":out["tier"],"note":"init"})
    }
    s["priorUsd"]=prior.into();
    let same=s["reset"]==out["reset"];
    if !same{
        for k in ["lastObservationAt","predictionAt","predictionPercent","predictionCostUsd","observedCostUsd"]{
            s[k]=V::Null
        }
    }
    let changed=!same||n(&s["cycleCostUsd"])>total+1e-6;
    s["reset"]=out["reset"].clone();
    if let Some((at,used,cost))=seen{
        if !same||at>s["lastObservationAt"].as_i64().unwrap_or(0)&&at>=s["localAt"].as_i64().unwrap_or(0){
            sync::observe(s,cost,used,changed);
            s["lastObservationAt"]=at.into()
        }
        if !same||at>=s["predictionAt"].as_i64().unwrap_or(0){
            s["predictionAt"]=at.into();
            s["predictionPercent"]=used.into();
            s["observedCostUsd"]=cost.into();
            s["predictionCostUsd"]=if used==0.{cost.min(n(&s["lastUiCostUsd"]))}else{cost}.into();
        }
    }else if changed&&s["hasAnchor"]==true{sync::observe(s,total,0.,true)}
    s["cycleCostUsd"]=total.into();
    s["localAt"]=local.into();
    output::render(out,s,total)
}
