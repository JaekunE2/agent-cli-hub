use super::*;
pub(super) fn waiting(t:&V)->bool{
    t["stage"]!="done"&&(t["reviewPaused"]==true||t["launchBlock"].is_object()||t["scopeAlert"].is_object()||
        matches!(t["reviewStatus"].as_str(),Some("awaiting-input"|"merge-blocked"|"error")))
}
pub(super) fn for_plan<'a>(tasks:&'a [V],version:&str)->Vec<&'a V>{
    let (mut needed,recent):(Vec<_>,Vec<_>)=tasks.iter().filter(|v|
        v["version"].as_str().unwrap_or_default()==version).partition(|t|waiting(t));
    needed.extend(recent.into_iter().rev().take(80usize.saturating_sub(needed.len())));
    needed
}
// The incoming feed is newest-first. Reserve the first activity slots for unresolved requests.
pub(super) fn owners(p:&V,turns:&[V])->Vec<(usize,usize,usize)>{
    let tasks=p["tasks"].as_array().map_or(&[][..],Vec::as_slice);
    let index=tasks.iter().enumerate().filter_map(|(i,t)|Some((t["id"].as_str()?,i))).collect::<HashMap<_,_>>();
    let mut selected=vec![];
    let mut seen=HashSet::new();
    for needed in [true,false]{
        for (i,t) in turns.iter().enumerate(){
            let Some(cards)=t["cards"].as_array()else{continue};
            let mut order=cards.iter().enumerate().filter_map(|(j,c)|Some((j,*index.get(c["id"].as_str()?)?))).collect::<Vec<_>>();
            order.sort_by_key(|(_,k)|*k);
            for (j,k) in order{
                if needed==waiting(&tasks[k])&&seen.insert(k){
                    selected.push((i,j,k));
                    if selected.len()==24{return selected}
                }
            }
        }
    }
    selected
}
#[test]
fn project_attention_prioritizes_old_questions_once_per_version(){
    let mut tasks=(0..200).map(|i|json!({"id":i.to_string(),"stage":"doing"})).collect::<Vec<_>>();
    tasks[0]["reviewStatus"]=json!("awaiting-input");
    tasks[1]["scopeAlert"]=json!({});
    tasks[1]["version"]=json!("next");
    tasks[2]["stage"]=json!("done");
    tasks[2]["reviewPaused"]=json!(true);
    let selected=for_plan(&tasks,"");
    assert_eq!(selected.len(),80);
    assert_eq!(selected[0]["id"],"0");
    assert_eq!(selected[1]["id"],"199");
    assert_eq!(for_plan(&tasks,"next").len(),1);
    let mut history=tasks.iter().rev().map(|t|json!({"cards":[t]})).collect::<Vec<_>>();
    history.insert(0,json!({"cards":[tasks[1]]}));
    let live=owners(&json!({"tasks":tasks}),&history);
    assert_eq!(live.len(),24);
    assert_eq!(live[0],(0,0,1));
    assert_eq!(live[1],(200,0,0));
    assert_eq!(live[2].2,199);
}
