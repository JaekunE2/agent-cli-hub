use super::*;
pub(crate) fn list(s:&V,output:&str)->Vec<V>{
    let id=text(&s["id"]);
    let mut entries=vec![];
    let mut held=vec![];
    for line in output.lines(){
        if let Some(v)=line.strip_prefix("ALLOC="){
            if let Some((nodes,gres))=v.split_once('|'){
                if gres.to_lowercase().contains("gpu"){held.extend(nodes.split(','))}
            }
        }else if let Some(v)=line.strip_prefix("NODE="){
            let mut parts=v.split('|');
            let (Some(node),Some(gres),Some(state))=(parts.next(),parts.next(),parts.next())else{continue};
            if partition(s,node).is_err()||parts.next().is_some()||state.contains(char::is_control){continue}
            let Some(model)=gres.split("gpu:").nth(1).and_then(|v|v.split(':').next())else{continue};
            let typ=if label(model)&&model.parse::<u32>().is_err(){model}else{"gpu"};
            entries.push((node,typ,state));
        }
    }
    entries.sort();entries.dedup_by_key(|v|v.0);
    entries.into_iter().take(256).enumerate().map(|(index,(node,typ,state))|{
        let total=s["slurm"]["gpuMB"][typ].as_u64().unwrap_or(16000);
        let down=!matches!(state.to_ascii_lowercase().as_str(),"idle"|"mixed"|"allocated"|"alloc"|"mix");
        let busy=held.contains(&node)||!state.eq_ignore_ascii_case("idle");
        json!({"key":format!("{id}:{index}"),"host":id,"index":index,"node":node,
            "name":format!("{} @ {node}",typ.to_ascii_uppercase()),"totalMB":total,
            "usedMB":if busy{total}else{0},"procs":[],"util":if busy{100}else{0},
            "slurmState":state,"error":down.then(||format!("Slurm {state}"))})
    }).collect()
}
