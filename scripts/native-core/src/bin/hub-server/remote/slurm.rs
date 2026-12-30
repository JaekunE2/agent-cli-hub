use super::*;
fn label(s:&str)->bool{
    !s.is_empty()&&s.len()<=128&&!s.starts_with('-')&&s.bytes().all(|n|n.is_ascii_alphanumeric()||b"._-".contains(&n))
}
fn partition<'a>(s:&'a V,node:&str)->Result<&'a str>{
    let sl=&s["slurm"];
    let part=sl["nodePartition"][node].as_str().or_else(||sl["partition"].as_str()).unwrap_or("gpu");
    if !sl.is_object()||!label(part)||!node.is_empty()&&(!label(node)||
       !sl["nodes"].is_null()&&!rows(&sl["nodes"]).iter().any(|v|*v==node)){return Err(BAD)}
    Ok(part)
}
pub(super) fn query(s:&V)->Result<String>{
    let part=partition(s,"")?;
    Ok(format!("sinfo -N -h -p {part} -o 'NODE=%N|%G|%T' && squeue -h -t R,CF -p {part} -o 'ALLOC=%N|%b'"))
}
pub(super) fn wrap(s:&V,node:&str,cmd:&str)->Result<String>{
    if node.is_empty(){return Ok(cmd.to_owned())}
    let p=partition(s,node)?;
    Ok(format!("srun -p {p} -w {node} -c 1 --mem=1000 -t 240 --quiet -J ccd-stage bash -c {}",ssh::quote(cmd)))
}
pub(super) fn job(s:&V,t:&V)->Result<V>{
    if !s["slurm"].is_object(){return Ok(V::Null)}
    let node=text(&t["device"]["node"]);
    if node.is_empty(){return Err(BAD)}
    let sl=&s["slurm"];
    let cpus=sl["cpus"].as_u64().unwrap_or(8);
    let mem=t["ramMB"].as_u64().or(sl["memMB"].as_u64()).unwrap_or(24000);
    if !(1..=4096).contains(&cpus)||!(1..=u32::MAX as u64).contains(&mem){return Err(BAD)}
    Ok(json!({"node":node,"local":sl["local"]==true,"partition":partition(s,node)?,"cpus":cpus,"mem":mem}))
}
mod parse;
pub(super) use parse::list;
