use super::*;
mod args;
pub(crate) fn plan(s:&V,t:&V,b:&V)->Result<(V,V)>{
    let id=text(&t["id"]);
    if !valid_id(id)||!t["gpuIndex"].is_u64(){return Err(REJECT)}
    let mut sources=vec![];
    let sync=text(&b["sync"]);
    if !sync.is_empty(){sources.push(json!({"path":folder(sync)?,"prefix":""}))}
    for src in rows(&b["stage"]){
        let p=folder(text(src))?;
        let leaf=p.file_name().and_then(|n|n.to_str()).filter(|n|name(n)).ok_or(REJECT)?;
        sources.push(json!({"path":p,"prefix":format!("{leaf}/")}));
    }
    let request_dir=text(&b["remote-dir"]);
    let slurm=slurm::job(s,t)?;
    let local=slurm["local"]==true;
    let base=if local{s["slurm"]["stageRoot"].as_str()}else{None};
    let root=base.or_else(||s["workdir"].as_str()).filter(|s|!s.is_empty()).unwrap_or(if local{"/tmp/ccd-stage"}else{"~"}).trim_end_matches('/');
    let temp=b["temporary"]==true;
    let fresh=b["fresh"]==true;
    if fresh&&(sync.is_empty()||temp||!request_dir.is_empty()){return Err(REJECT)}
    if temp&&(sync.is_empty()||!request_dir.is_empty())||sources.len()>32{return Err(REJECT)}
    let work=if temp{format!("{root}/.ccd-transfer/{id}")}
        else if !request_dir.is_empty(){request_dir.into()}
        else if !sources.is_empty(){format!("{root}/ccd-sync/{id}")}else{root.into()};
    if work.is_empty()||!registry::validate::dir(&work){return Err(REJECT)}
    let dest=folder(if sync.is_empty(){text(&b["cwd"])}else{sync})?;
    let mut dirs=vec![];
    for n in text(&b["fetch"]).split(',').map(str::trim).filter(|s|!s.is_empty()){
        if !name(n)||dirs.len()>=32||dirs.contains(&n){return Err(REJECT)}
        dirs.push(n)
    }
    let (cmd,venv)=args::map(s,b,&sources,&work)?;
    let server=format!("{}:{}",text(&s["ssh"]),opt(s,"port",22));
    let exclude=text(&b["sync-exclude"]).split(',').map(str::trim).filter(|v|!v.is_empty()).collect::<Vec<_>>();
    let plan=json!({"id":id,"server":server,"exclude":exclude,"workdir":work,"dirs":dirs,"dest":dest,
        "node":if local{slurm["node"].clone()}else{V::Null},"temporary":temp,"fresh":fresh,"onHub":true,"sources":sources});
    let run=json!({"id":id,"slurm":slurm,"work":work,"cmd":cmd,"venv":venv,"gpu":t["gpuIndex"],"temporary":temp});
    Ok((plan,run))
}
