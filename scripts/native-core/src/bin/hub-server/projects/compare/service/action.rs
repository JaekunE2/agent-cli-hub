use super::*;
pub(super) fn update(scope:&Scope,mut v:V,catalog:&V,b:&V)->Checked<(V,Vec<worker::Job>)>{
    let list=rows(&v["candidates"]);
    if !matches!(s(&b["action"]),"combine"|"refine")||b["id"]!=v["id"]||v["state"]!="done"||
        !v["applied"].is_null()||list.len()>=16||b["base"]==b["other"]{return Err(stale())}
    repo::fresh(scope,&v)?;
    let left=check::row(&v,&b["base"])?;
    let right=check::row(&v,&b["other"])?;
    let mut job=if b["action"]=="combine"{
        let files=rows(&b["files"]);
        if files.is_empty()||files.len()>16{return Err(bad())}
        let mut edits=left["edits"].clone();
        let mut names=HashSet::new();
        for path in files.iter().map(s){
            let Some(file)=right["edits"].get(path).filter(|v|v.is_string())else{return Err(bad())};
            if !names.insert(path){return Err(bad())}
            edits[path]=file.clone();
        }
        if edits==left["edits"]{return Err(bad())}
        let mut job=worker::Job::new(json!({"label":format!("{} + {} · 파일 {}개",s(&left["label"]),s(&right["label"]),files.len())}));
        job.edits=edits;
        job
    }else{
        let text=s(&b["instruction"]).trim();
        if list.last().is_none_or(|c|c["id"]!=b["last"]){return Err(stale())}
        if text.is_empty()||text.chars().count()>2000{return Err(bad())}
        let mut job=worker::Job::new(targets::choose(catalog,&b["agent"],&json!({"account":b["account"]}))?);
        job.target["direction"]=json!(text);
        job.target["label"]=json!(format!("{} · 조합 수정",s(&job.target["label"])));
        job
    };
    job.left=left;
    job.right=right;
    job.transfer=b["files"].clone();
    v["state"]=json!("running");
    Ok((v,vec![job]))
}
