use super::*;
#[derive(Clone,Copy)]
struct Mark{at:u64,state:&'static str}
fn apply(t:&mut V,mark:Mark){
    let at=|k:&str|t[k].as_u64().unwrap_or(0);
    if mark.at<at("startedAt"){return}
    if mark.state=="running"{t["directBusy"]=true.into();return}
    if t["directBusy"]==true||t["status"]=="busy"||
        ["lastInputAt","turnEndedAt","turnStoppedAt"].iter().any(|k|at(k)>mark.at){return}
    t["directOutcome"]=mark.state.into();
}
fn order(m:&Mark)->(bool,u64){(m.state=="running",m.at)}
pub(crate) fn add_direct_status(terms:&mut [V]){
    let mut latest=HashMap::<String,Mark>::new();
    {
        let Ok(jobs)=JOBS.lock()else{return};
        for call in jobs.values(){
            let Ok(row)=call.row.lock()else{continue};
            let key=if let Some(sid)=row["sessionId"].as_str().filter(|s|!s.is_empty()){
                sid.to_owned()
            }else if let Some(id)=row["termId"].as_str().filter(|s|!s.is_empty()){
                format!("term:{id}")
            }else{continue};
            let state=match text(&row["status"]){
                "running"=>"running",
                _ if row["cancelled"]==true=>"stopped",
                "error"=>"failed","done"=>"done",_=>continue
            };
            let mark=Mark{at:call.started,state};
            if latest.get(&key).is_none_or(|v|order(v)<order(&mark)){latest.insert(key,mark);}
        }
    }
    if latest.is_empty(){return}
    for t in terms{
        if let Some(mark)=[latest.get(text(&t["sessionId"])),latest.get(&format!("term:{}",text(&t["id"])))]
            .into_iter().flatten().copied().max_by_key(order){
            apply(t,mark)
        }
    }
}
#[test]
fn direct_status_isolated_from_terminal_lifetime(){
    let mut v=json!({"status":"busy","startedAt":20});
    let mut mark=Mark{at:24,state:"failed"};
    apply(&mut v,mark);
    assert!(v["directOutcome"].is_null());
    v["status"]="idle".into();
    v["lastInputAt"]=30.into();
    apply(&mut v,mark);
    assert!(v["directOutcome"].is_null());
    mark.at=31;
    apply(&mut v,mark);
    assert_eq!(v["directOutcome"],"failed");
    assert_eq!(v["status"],"idle");
    let mut replaced=json!({"startedAt":45});
    apply(&mut replaced,Mark{at:40,state:"running"});
    assert!(replaced["directBusy"].is_null());
    apply(&mut replaced,Mark{at:50,state:"running"});
    assert_eq!(replaced["directBusy"],true);
}
