use super::*;
pub fn linked(t:&V)->bool{t["kind"]=="event"&&matches!(text(&t["event"]),"succeeded"|"failed")}
pub fn validate(item:&V,schedules:&[V])->Result<V>{
    let trigger=&item["trigger"];
    let mut items:Vec<_>=schedules.iter().filter(|s|s["id"]!=item["id"]&&s["state"]!="archived").collect();
    let same=|s:&V|s["prompt"]==item["prompt"]&&s["target"]==item["target"];
    if items.iter().any(|s|same(s)&&(
        (s["trigger"]["event"]=="failed"&&s["trigger"]["target"]==item["id"])||
        (trigger["event"]=="failed"&&trigger["target"]==s["id"]))){
        return Err("실패 이벤트로 같은 작업을 자동 재실행할 수 없습니다.")
    }
    if linked(trigger){
        if !items.iter().any(|s|s["id"]==trigger["target"]){return Err("선행 스케줄을 확인하세요.")}
        if items.iter().any(|s|s["trigger"]["event"]==trigger["event"]&&
            s["trigger"]["target"]==trigger["target"]&&same(s)){
            return Err("같은 조건에 이 작업이 이미 연결되어 있습니다.")
        }
    }
    items.push(item);
    let mut stack=vec![item];
    let mut seen=HashSet::new();
    while let Some(row)=stack.pop(){
        if !seen.insert(text(&row["id"])){continue}
        let src=&row["trigger"];
        let agent=src["event"]=="agent";
        if !linked(src)&&!agent{continue}
        for s in &items{
            let id=if agent{&s["target"]["sessionId"]}else{&s["id"]};
            if id!=&src["target"]{continue}
            if s["id"]==item["id"]{return Err("같은 세션이나 스케줄을 순환 호출할 수 없습니다.")}
            stack.push(*s);
        }
    }
    Ok(V::Null)
}
