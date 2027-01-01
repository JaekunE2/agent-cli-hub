use super::*;
pub(super) fn read(c:&Room)->Result<V>{
    let mut out=json!({"projectId":c.p["id"],"members":c.people,"visualization":diagram::make(c),
        "meetingArmed":meeting::armed(text(&c.p["id"])),"teamEnabled":c.b["team"].is_object(),
        "recoveryEnabled":c.b["team"]["recoverySince"].as_u64().unwrap_or(0)>0,
        "targets":if c.remote{Vec::<V>::new()}else{wake::rows_for(c)}});
    for k in ["messages","notices","claims","claimHistory","subscriptions","events","jointReviews"]{
        out[k]=c.b[k].clone()
    }
    board::snapshot(c,&mut out);
    Ok(out)
}
