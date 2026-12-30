use super::*;
pub(super) fn names(mut paths:Vec<String>,words:&[String],hits:&HashSet<String>)->Vec<String>{
    paths.retain(|s|focus::safe(s));
    paths.sort_unstable();paths.dedup();
    let mut candidates=paths.into_iter().map(|path|{
        let name=path.to_lowercase();
        let base=name.rsplit('/').next().unwrap();
        let stem=base.split('.').next().unwrap();
        let entry=matches!(stem,"server"|"index"|"main"|"app"|"routes"|"package"|"cargo")||base.starts_with("routes-");
        let test=name.split(['.','/','-','_']).any(|s|matches!(s,"test"|"tests"|"spec"));
        let score=words.iter().map(|w|if stem==w||stem.strip_suffix('s')==Some(w.as_str()){14}
            else if base.contains(w){if w.len()>3{8}else{3}}
            else if name.contains(w){1}else{0}).sum::<i32>()+
            i32::from(hits.contains(&path))*2+i32::from(entry)*3;
        (-score,path.len(),path,test,entry,name)
    }).collect::<Vec<_>>();
    candidates.sort_unstable();
    let mut selected=HashSet::new();
    let mut budget=3500;
    let mut out=vec![];
    let mut pick=|i:usize|{
        let name=&candidates[i].2;
        if name.len()+3<=budget&&out.len()<48&&selected.insert(i){
            budget-=name.len()+3;
            out.push(name.clone());
        }
    };
    for word in words.iter().take(10){
        for (i,_) in candidates.iter().enumerate().filter(|(_,v)|!v.3&&v.5.contains(word)).take(2){pick(i)}
    }
    for (i,_) in candidates.iter().enumerate().filter(|(_,v)|v.0<0&&!v.3).take(14){pick(i)}
    for (i,_) in candidates.iter().enumerate().filter(|(_,v)|v.0<0&&v.3).take(6){pick(i)}
    for (i,_) in candidates.iter().enumerate().filter(|(_,v)|v.4).take(8){pick(i)}
    for i in 0..candidates.len().min(48){pick(i)}
    out
}
