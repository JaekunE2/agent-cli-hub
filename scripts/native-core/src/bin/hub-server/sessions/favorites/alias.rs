use super::*;
pub(super) fn valid(key:&str,fav:bool)->bool{
    session(key)||fav&&key.strip_prefix("proj:").is_some_and(|id|ident(id)&&id.len()<=80)
}
pub(super) fn sid(t:&V)->Option<String>{
    let s=format!("sid:{}",text(&t["sessionId"]));
    session(&s).then_some(s)
}
pub(in crate::sessions) fn keys(b:&V,terms:&[V],fav:bool)->Result<Vec<String>>{
    let supplied=if list(&b["keys"]).is_empty(){std::slice::from_ref(&b["key"])}else{list(&b["keys"])};
    if supplied.len()>300||!supplied.iter().all(|k|valid(text(k),fav)){return Err(INVALID)}
    let mut keys=supplied.iter().map(|v|text(v).to_string()).collect::<Vec<_>>();
    let mut merged=keys.iter().cloned().collect::<HashSet<_>>();
    for t in terms{
        let Some(id)=sid(t)else{continue};
        let term=format!("term:{}",text(&t["id"]));
        if !session(&term){continue}
        if merged.contains(&term){
            if fav&&keys[0]==term{keys[0]=id.clone()}
            merged.insert(id);
        }
    }
    for t in terms{
        if sid(t).is_some_and(|id|merged.contains(&id)){
            let k=format!("term:{}",text(&t["id"]));
            if session(&k){merged.insert(k);}
        }
    }
    let first=keys.remove(0);
    merged.remove(&first);
    Ok(std::iter::once(first).chain(merged).collect())
}
