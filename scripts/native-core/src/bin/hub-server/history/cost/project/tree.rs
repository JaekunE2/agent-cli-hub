use super::*;

// Accumulate each leaf once. A malformed cycle cannot feed totals back into itself.
pub(super) fn rollup<'a>(tasks:&'a[V],versions:&HashMap<&'a str,&str>,own:&HashMap<&'a str,Group>)->V{
    let mut links=HashMap::new();
    let mut pending=HashMap::new();
    let mut sub=HashMap::new();
    for &id in versions.keys().chain(own.keys()){pending.insert(id,0usize);}
    for t in tasks{
        let (Some(id),Some(parent))=(label(&t["id"]),label(&t["parentId"]))else{continue};
        if id!=parent&&versions.get(id)==versions.get(parent)&&!links.contains_key(id){
            links.insert(id,parent);
            *pending.entry(parent).or_default()+=1;
        }
    }
    let mut todo=pending.iter().filter_map(|(&id,&n)|(n==0).then_some(id)).collect::<Vec<_>>();
    while let Some(id)=todo.pop(){
        let Some(&parent)=links.get(id)else{continue};
        let (mut descendants,count)=sub.get(id).cloned().unwrap_or((Group::default(),0usize));
        if let Some(item)=own.get(id){descendants.join(item)}
        let (row,n)=sub.entry(parent).or_insert_with(||(Group::default(),0usize));
        row.join(&descendants);
        *n+=count+1;
        if let Some(left)=pending.get_mut(parent){
            *left-=1;
            if *left==0{todo.push(parent)}
        }
    }
    let mut out=json!({});
    for id in pending.keys(){
        let (descendants,count)=sub.remove(id).unwrap_or_default();
        let mut group=own.get(id).cloned().unwrap_or_default();
        let own=group.total;
        group.join(&descendants);
        let mut row=group.view();
        row["ownTotal"]=own.usage();
        row["subTotal"]=descendants.total.usage();
        row["subSessions"]=json!(descendants.sessions);
        row["subtaskCount"]=json!(count);
        out[*id]=row;
    }
    out
}
