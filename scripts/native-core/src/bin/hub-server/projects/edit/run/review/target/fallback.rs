use super::*;
pub(super) fn add(list:&mut Vec<V>){
    let first=list[0].clone();
    let agent=text(&first["agent"]);
    if !matches!(agent,"codex"|"claude"|"agy"){return}
    if agent=="agy"{
        let (models,left)=options::choices::catalog(agent,text(&first["account"]));
        let mut groups=HashSet::new();
        for pair in models{
            let Some((model,e))=pair.split_once('@')else{continue};
            if left[model].as_u64().unwrap_or(0)==0||!text(&first["effort"]).is_empty()&&first["effort"]!=e{continue}
            let group=model.rsplit_once('-').map_or(model,|(g,_)|g);
            if text(&first["model"]).starts_with(group)||!groups.insert(group.to_owned()){continue}
            let mut next=first.clone();
            next["model"]=json!(model);
            if !list.contains(&next){list.push(next)}
        }
    }
    let Ok(accounts)=crate::store::accounts::candidates()else{return};
    for row in accounts{
        let id=text(&row["id"]);
        if row["agent"]!=agent||matches!(id,""|"default"|"auto-codex")||id.contains(':'){continue}
        let mut next=first.clone();
        next["account"]=json!(id);
        if !list.contains(&next){list.push(next)}
    }
}
