use super::*;
fn clear(s:&mut V){
    s["pendingCostUsd"]=0.into();
    s["pendingPoints"]=0.into();
}
fn calibrate(s:&mut V){
    let points=n(&s["pendingPoints"]);
    let observed=100.*n(&s["pendingCostUsd"])/points;
    let prior=n(&s["priorUsd"]);
    if observed<prior*0.6{s["note"]="rejected_external".into();return}
    if observed>prior*1.65{s["note"]="rejected_rolling".into();return}
    let weight=points.min(100.);
    let old=n(&s["weightPoints"]);
    let scale=((100.-weight)/old.max(1e-9)).min(1.);
    s["weightedBudgetSum"]=(n(&s["weightedBudgetSum"])*scale+weight*observed).into();
    s["weightPoints"]=(old*scale+weight).into();
    s["note"]="calibrated".into();
}
pub(super) fn observe(s:&mut V,cost:f64,used:f64,changed:bool){
    let points=used-n(&s["lastUiPercent"]);
    let delta=cost-n(&s["lastUiCostUsd"]);
    let budget=basis(s);
    if changed||s["hasAnchor"]!=true||points<0.||delta< -1e-6{
        let initial=s["hasAnchor"]!=true;
        s["hasAnchor"]=true.into();
        s["note"]=if initial{"initial_anchor_set"}else if changed{"new_cycle_started"}else{"ui_decreased_reanchored"}.into();
        s["lastUiPercent"]=used.into();
        s["lastUiCostUsd"]=if used==0.&&(changed||initial){0.}else{cost}.into();
        clear(s);
        return
    }
    if points==0.{
        if 100.*delta/budget>=3.{
            s["lastUiCostUsd"]=cost.into();
            s["note"]="flat_ui_reanchored".into();
            clear(s)
        }
        return
    }
    if used<100.{
        if delta<=0.||points>=3.&&100.*delta/points<budget*0.6{
            clear(s);
            s["note"]=if delta<=0.{"skipped_external"}else{"skipped_external_auto"}.into()
        }else{
            s["pendingCostUsd"]=(n(&s["pendingCostUsd"])+delta).into();
            s["pendingPoints"]=(n(&s["pendingPoints"])+points).into();
            if n(&s["pendingPoints"])>=10.{calibrate(s);clear(s)}
        }
    }
    s["lastUiPercent"]=used.into();
    s["lastUiCostUsd"]=cost.into()
}
