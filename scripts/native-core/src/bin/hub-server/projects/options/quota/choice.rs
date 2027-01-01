use super::*;

pub(crate) fn decorate(agent:&str,rows:&mut [V]){
    let snap=snapshot();
    let default=snap.lookup(agent,"default");
    for row in rows{
        let id=s(&row["id"]);
        if let Some(report)=snap.lookup(agent,id){
            let duplicate=!matches!(id,"default"|"local")&&default.as_ref().is_some_and(|d|report.same(d));
            report.describe(row);
            if duplicate{row["sameAsDefault"]=true.into()}
        }
    }
}

// Only collapse verified identities on the display copy. Explicit launch IDs remain valid.
pub(crate) fn unique(rows:&mut Vec<V>){
    let snap=snapshot();
    rows.sort_by_key(|r|(r["current"]!=true||r["sameAccount"]==true,r["default"]!=true));
    let mut seen=std::collections::HashMap::new();
    let mut keep=vec![];
    for mut row in rows.drain(..){
        let report=snap.lookup(s(&row["agent"]),s(&row["id"]));
        if let Some(key)=report.and_then(|r|r.data["alias"].as_u64()){
            if let Some(&i)=seen.get(&key){
                let first:&mut V=&mut keep[i];
                if first["default"]==true&&row["default"]!=true&&!s(&row["label"]).is_empty(){
                    first["label"]=row["label"].take();
                }
                if row["best"]==true&&first["usable"]==true&&first["current"]!=true{first["best"]=true.into()}
                continue
            }
            seen.insert(key,keep.len());
        }
        keep.push(row)
    }
    *rows=keep;
}
