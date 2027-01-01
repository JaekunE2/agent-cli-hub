use super::*;

fn workspace_footer(lines:&[&str])->Option<V>{
    let prompt=lines.iter().rposition(|s|s.starts_with('›'))?;
    let footer=lines.get(prompt+1..)?;
    let footer=if footer.first()?.chars().all(|c|matches!(c,'─'|'━')){&footer[1..]}else{footer};
    if !(1..=3).contains(&footer.len())||footer.iter().any(|s|s.starts_with("~~~")||s.starts_with("```")){return None}
    let (head,path)=footer[0].split_once(" · ")?;
    if !std::path::Path::new(path.trim()).is_absolute(){return None}
    let fields=state::settings(&[format!("? for shortcuts · {head}")],"codex");
    (fields["model"].is_string()&&fields["effort"].is_string()).then_some(fields)
}

pub(super) fn footer(lines:&[&str],agent:&str)->V{
    let Some((&last,before))=lines.split_last()else{return json!({})};
    // Codex can render two notification rows below the workspace status, with no shortcut hint.
    if agent=="codex"{
        if let Some(model)=workspace_footer(lines){return model}
    }
    let shortcuts=agent=="codex"&&last.contains("? for shortcuts")&&!last.to_ascii_lowercase().contains("gpt-");
    let (line,above)=if shortcuts||last=="? for shortcuts"{
        let Some((&line,above))=before.split_last()else{return json!({})};
        (line,above)
    }else{(last,before)};
    let prompt=above.iter().rev().find(|s|!s.starts_with(['─','━','╰','└']))
        .is_some_and(|s|matches!(*s,"›"|"❯"|"› Ask Codex to do anything"|"› Ask anything")||shortcuts&&s.starts_with("› "));
    if !prompt&&above.iter().any(|s|s.starts_with("```")||s.starts_with("~~~")){return json!({})}
    let marked=model::strip(line,agent).1;
    let status=prompt&&line.contains(['·','|'])&&!line.starts_with(['›','❯','>','⎿']);
    if marked||status{
        // A compact Codex footer can put the shortcuts label on its own line.
        let joined=if status&&shortcuts{
            let text=line.split_once(" · ").map_or(line,|(name,_)|name);
            format!("? for shortcuts · {text}")
        }else{line.to_owned()};
        let v=state::settings(&[joined],agent);
        if v["model"].is_string(){return v}
    }
    // Claude command confirmations must immediately follow the matching command.
    if agent=="claude"{
        for pair in lines.windows(2).rev(){
            if !pair[1].starts_with('⎿'){continue}
            let Some(command)=pair[0].strip_prefix('❯')else{continue};
            if matches!(command.split_whitespace().next(),Some("/model"|"/effort")){
                return state::settings(&[pair[1].to_owned()],agent)
            }
        }
    }
    json!({})
}
