use super::*;

// Display-only. Never use this sample to decide whether a process may be closed.
pub(crate) fn details(pid:u32,original:&V)->Option<(V,V)>{
    let root=windows::sample(pid)?;
    let mut names=HashMap::new();
    let graph=windows::graph(Some(&mut names))?;
    let mut stack=vec![];
    for row in original.as_array()?{
        let id=u32::try_from(row["pid"].as_u64()?).ok()?;
        if !graph.get(&pid)?.contains(&id)||row["name"]!=*names.get(&id)?{return None}
        stack.push((id,root.born))
    }
    let mut rows=vec![];
    let mut seen=HashSet::from([pid]);
    while let Some((id,parent))=stack.pop(){
        if !seen.insert(id){continue}
        let name=names.get(&id)?;
        if name.eq_ignore_ascii_case("conhost.exe"){continue}
        let sample=windows::sample(id).filter(|v|v.born>=parent)?;
        if let Some(next)=graph.get(&id){
            stack.extend(next.iter().map(|c|(*c,sample.born)));
        }
        let group=name.to_ascii_lowercase();
        rows.push(json!({"pid":id,"name":name,"wsBytes":sample.ram,
            "group":group.strip_suffix(".exe").unwrap_or(&group),"hasChildren":graph.contains_key(&id)}));
        if rows.len()>512{return None}
    }
    if windows::sample(pid)?.born!=root.born{return None}
    rows.sort_by_key(|v|std::cmp::Reverse(v["wsBytes"].as_u64()));
    let groups=group(&rows);
    Some((V::Array(rows),groups))
}
fn group(rows:&[V])->V{
    let mut by=HashMap::new();
    for row in rows{
        let name=&row["group"];
        let ids=by.entry(name.as_str().unwrap_or("")).or_insert((0u64,vec![]));
        ids.0=ids.0.saturating_add(row["wsBytes"].as_u64().unwrap_or(0));
        ids.1.push(&row["pid"]);
    }
    let mut groups=by.into_iter().map(|(n,(ram,pids))|
        json!({"name":n,"ramBytes":ram,"count":pids.len(),"pids":pids})).collect::<Vec<_>>();
    groups.sort_by_key(|g|(std::cmp::Reverse(g["ramBytes"].as_u64()),g["name"].to_string()));
    V::Array(groups)
}
