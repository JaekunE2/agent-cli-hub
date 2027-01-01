use super::*;

pub(super) async fn read(client:&reqwest::Client,port:u16,key:&str,t:&Target)->Option<V>{
    let response=client.get(format!("http://127.0.0.1:{port}/screen"))
        .header("x-token",key).timeout(Duration::from_millis(400))
        .query(&[("id",t.id.as_str()),("lines","8"),("input","1"),
            ("expectedStartedAt",&t.started.to_string()),("expectedSessionId",&t.session),
            ("expectedConsolePid",&t.pid.to_string())])
        .send().await.ok()?.error_for_status().ok()?;
    if response.content_length()?>64*1024{return None}
    extract(&response.json::<V>().await.ok()?,t)
}

pub(super) fn extract(body:&V,target:&Target)->Option<V>{
    if body["ok"]!=true||Target::from_row(body).as_ref()!=Some(target){return None}
    // inputLines is the visible VT surface. Never parse scrollback, chat text or raw bytes.
    let rows=body["inputLines"].as_array()?;
    if rows.len()>8||!rows.iter().all(V::is_string){return None}
    let lines:Vec<_>=rows.iter().filter_map(V::as_str).map(str::trim).filter(|l|!l.is_empty()).collect();
    let mut observed=footer(&lines,&target.agent);
    observed.as_object_mut()?.retain(|k,_|matches!(k.as_str(),"model"|"effort"));
    Some(observed)
}

fn footer(lines:&[&str],agent:&str)->V{
    let Some((&last,before))=lines.split_last()else{return json!({})};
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
