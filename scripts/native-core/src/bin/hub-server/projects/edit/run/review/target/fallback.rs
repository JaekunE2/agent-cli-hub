use super::*;
use crate::projects::details::verification::contract::{ModelChain,ModelEntry};

// Only models with observed availability on the original account are automatic candidates.
pub(super) fn add(list:&mut Vec<V>)->bool{
    let first=&list[0];
    let agent=text(&first["agent"]);
    if !matches!(agent,"codex"|"claude"|"agy"){return false}
    let (models,left)=options::choices::catalog(agent,text(&first["account"]));
    extend(list,models,&left)
}
fn extend(list:&mut Vec<V>,models:Vec<String>,left:&V)->bool{
    let first=list[0].clone();
    let agent=text(&first["agent"]);
    let effort=text(&first["effort"]);
    let mut groups=HashSet::new();
    let mut alternatives=vec![];
    for pair in models{
        let Some((model,level))=pair.split_once('@')else{continue};
        if !effort.is_empty()&&effort!=level||left[model].as_u64().unwrap_or(0)==0{continue}
        let group=if agent=="agy"{model.rsplit_once('-').map_or(model,|(g,_)|g)}else{model};
        if first["model"]==model||agent=="agy"&&text(&first["model"]).starts_with(group)||
            !groups.insert(group.to_owned()){continue}
        let mut next=first.clone();
        next["model"]=json!(model);
        if let Some(row)=next.as_object_mut(){row.remove("serviceTier");}
        if agent=="agy"{next["effort"]=json!(level)}
        if !list.contains(&next){alternatives.push(next)}
    }
    alternatives.sort_by_key(|v|std::cmp::Reverse(left[text(&v["model"])].as_u64()));
    list.extend(alternatives.into_iter().take(3));
    if !left[text(&first["model"])].as_u64().is_some_and(|n|n<=5){return false}
    let lane=chain(list);
    let Some((index,_))=lane.select_available(|m|{
        m.cli==agent&&left[&m.model].as_u64().is_some_and(|n|n>5)
    })else{return false};
    let selected=list.remove(index);
    list.insert(0,selected);
    true
}

pub(super) fn chain(candidates:&[V])->ModelChain{
    ModelChain::new("review",candidates.iter().map(|v|ModelEntry{
        cli:text(&v["agent"]).to_owned(),
        model:text(&v["model"]).to_owned(),
        reasoning_effort:v["effort"].as_str().filter(|s|!s.is_empty()).map(str::to_owned),
    }).collect())
}

#[cfg(test)] mod tests;
