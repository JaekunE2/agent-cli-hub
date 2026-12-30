use super::*;
pub(super) fn map(s:&V,b:&V,sources:&[V],work:&str)->Result<(Vec<String>,String)>{
    let env=text(&b["env"]);
    let venv=if env.is_empty(){""}else{s["envs"][env].as_str().ok_or(REJECT)?};
    if !registry::validate::dir(venv){return Err(REJECT)}
    let mut paths=Vec::new();
    for src in sources{
        paths.push((text(&src["path"]).replace('\\',"/"),format!("{work}/{}",text(&src["prefix"]))));
    }
    if let Some(m)=s["pathMap"].as_object(){
        for (k,v) in m{
            if let Some(path)=v.as_str().filter(|p|registry::validate::dir(p)){
                paths.push((k.replace('\\',"/"),path.into()))
            }
        }
    }
    paths.sort_by_key(|(k,_)|std::cmp::Reverse(k.len()));
    let mut out=Vec::new();
    let args=rows(&b["command"]);
    if args.is_empty()||args.len()>256{return Err(REJECT)}
    for (i,v) in args.iter().enumerate(){
        let raw=v.as_str().ok_or(REJECT)?;
        if raw.contains(char::is_control)||raw.len()>8192||i==0&&raw.trim().is_empty(){return Err(REJECT)}
        let bin=raw.rsplit(['/','\\']).next().unwrap_or("").to_ascii_lowercase();
        if i==0&&matches!(bin.as_str(),"python"|"python.exe"|"python3"|"python3.exe"){
            out.push(if !venv.is_empty(){format!("{venv}/bin/python")}else{s["python"].as_str().filter(|p|!p.is_empty()).unwrap_or("python3").into()});
            continue
        }
        let (prefix,path)=raw.split_once('=').filter(|_|raw.starts_with('-')).map_or(("",raw),|(flag,p)|(&raw[..flag.len()+1],p));
        let p=path.replace('\\',"/");
        if p.as_bytes().get(1)==Some(&b':'){
            let found=paths.iter().find(|(from,_)|p.get(..from.len()).is_some_and(|r|r.eq_ignore_ascii_case(from))&&
                (p.len()==from.len()||p.as_bytes().get(from.len())==Some(&b'/')));
            let Some((root,to))=found else{
                let m=mirror(s,&p)?;
                out.push(format!("{prefix}{m}"));continue
            };
            let tail=&p[root.len()..];
            if !registry::validate::dir(tail){return Err(REJECT)}
            out.push(format!("{prefix}{}{tail}",to.trim_end_matches('/')))
        }else{out.push(if path.contains('\\')&&!path.contains(' '){format!("{prefix}{p}")}else{raw.to_owned()})}
    }
    Ok((out,venv.to_owned()))
}
fn mirror(s:&V,p:&str)->Result<String>{
    if !s["slurm"].is_object(){return Err(REJECT)}
    let base=if s["slurm"]["local"]==true{
        s["slurm"]["stageRoot"].as_str().or(s["workdir"].as_str()).unwrap_or("/tmp/ccd-stage").into()
    }else{servers::config()?["nasMirror"].as_str().map(str::to_owned)
        .or_else(||s["workdir"].as_str().map(|v|format!("{v}/mirror"))).ok_or(REJECT)?};
    storage::remote(&base,p)
}
