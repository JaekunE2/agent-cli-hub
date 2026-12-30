pub(super) fn normalize(raw:String,effort:String,agent:&str)->(String,String){
    if raw=="default"{return (String::new(),effort)}
    let family=raw.trim_start_matches("claude ");
    let mut model=if matches!(family.split(' ').next(),Some("opus"|"haiku"|"sonnet")){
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
            else if has{level}else if four||model.starts_with("claude-"){"high"}else{"medium"};
        let suffix=if matches!(value,"max"|"xhigh"|"ultra"){if four{"xhigh"}else{"high"}}else{value};
        let normalized=suffix.to_owned();
        if has{model.truncate(model.len()-1-level.len())}
        return (format!("{model}-{normalized}"),normalized)
    }
    (model,effort)
}
