use super::*;
fn visit<'a>(id:&'a str,map:&HashMap<&'a str,&'a V>,auto:bool,state:&mut HashMap<&'a str,bool>)->Result<()>{
    match state.insert(id,false){
        Some(false)=>return Err((StatusCode::BAD_REQUEST,"서로 기다리는 선행 작업이 있습니다.")),
        Some(true)=>{state.insert(id,true);return Ok(())}
        None=>{}
    }
    let &task=map.get(id).ok_or(INVALID)?;
    let run=task["stage"]=="planned"&&task["autoExclude"]!=true&&(auto||!task["leaderTurnId"].is_null());
    let links=if run{task.get("prerequisites").unwrap_or(&task["after"])}else{&task["after"]};
    for key in rows(links){visit(text(key),map,auto,state)?}
    if run{
        for (&child,t) in map{
            if t["parentId"]==id&&t["stage"]=="planned"&&t["autoExclude"]!=true&&(auto||!t["leaderTurnId"].is_null()){
                visit(child,map,auto,state)?;
            }
        }
    }
    state.insert(id,true);
    Ok(())
}
pub(super) fn check<'a>(map:&HashMap<&'a str,&'a V>,auto:bool)->Result<()>{
    if !auto&&map.values().all(|t|t["leaderTurnId"].is_null()){return Ok(())}
    let mut state=HashMap::new();
    for &id in map.keys(){visit(id,map,auto,&mut state)?}
    Ok(())
}
