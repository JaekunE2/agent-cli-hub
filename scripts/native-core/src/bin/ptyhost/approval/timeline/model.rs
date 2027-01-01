pub(super) fn strip<'a>(line:&'a str,agent:&str)->(&'a str,bool){
    let s=line.trim();
    if agent=="codex"&&s.starts_with('│'){
        let inner=s.trim_matches([' ','│']);
        if let Some(m)=inner.strip_prefix("model:").or_else(||inner.strip_prefix("Model:")){
            return (m.trim().trim_end_matches("/model to change").trim(),true)
        }
    }
    if matches!(agent,"agy"|"codex"){
        for key in ["? for shortcuts","esc to cancel","Esc to cancel"]{
            if let Some(m)=s.strip_prefix(key){return (m.trim_start_matches([' ','·','|']),true)}
        }
    }
    (s.trim_start_matches(['⎿',' ']),false)
}

pub(super) fn status(agent:&str,raw:&str,tail:&str,marked:bool)->bool{
    if raw=="default"{return marked}
    let family=raw.starts_with("claude")||matches!(raw.split(' ').next(),Some("opus"|"haiku"|"sonnet"|"fable"));
    let known=match agent{
        "codex"=>raw.starts_with("gpt-")||raw.starts_with('o')&&raw.as_bytes().get(1).is_some_and(u8::is_ascii_digit),
        "claude"=>family,
        "agy"=>raw.starts_with("gemini")||raw.starts_with("orchestrator")||raw.starts_with("gpt-oss")||family,
        _=>false,
    };
    if !known{return false}
    if tail.is_empty(){return marked}
    let first=tail.split(['·','|']).next().unwrap_or("").trim();
    matches!(first,"full access"|"read-only"|"workspace-write"|"plan mode"|"auto mode")||
        first.starts_with(['~','/'])||first.as_bytes().get(1)==Some(&b':')||
        first.split_once('%').is_some_and(|(n,_)|n.parse::<u8>().is_ok_and(|v|v<=100))
}

pub(super) fn normalize(raw:String,effort:String,agent:&str)->(String,String){
    if raw=="default"{return (String::new(),effort)}
    let family=raw.trim_start_matches("claude ");
    let mut model=if matches!(family.split(' ').next(),Some("opus"|"haiku"|"sonnet"|"fable")){
        format!("claude-{}",family.replace([' ','.'],"-"))
    }else{raw.replace(' ',"-")};
    if agent!="agy"{return (model,effort)}
    if let Some(tier)=raw.strip_prefix("orchestrator"){
        let suffix=tier.trim_matches([' ','(',')']);
        let tag=if matches!(suffix,""|"carbon"){String::new()}else{format!("-{suffix}")};
        return (format!("gemini-pro-orchestrator{tag}"),String::new())
    }
    if model.starts_with("gemini-4-")||model.starts_with("gemini-3.8-flash")||
        model.starts_with("gpt-oss-120b")||model.starts_with("claude-")&&model.contains("-5-5"){
        let level=model.rsplit('-').next().unwrap_or("");
        let has=matches!(level,"low"|"medium"|"high"|"xhigh"|"max"|"ultra");
        let four=model.starts_with("gemini-4-");
        let value:&str=if !effort.is_empty(){&effort}
            else if has{level}else{return (model,effort)};
        let suffix=if matches!(value,"max"|"xhigh"|"ultra"){if four{"xhigh"}else{"high"}}else{value};
        let normalized=suffix.to_owned();
        if has{model.truncate(model.len()-1-level.len())}
        return (format!("{model}-{normalized}"),normalized)
    }
    (model,effort)
}
