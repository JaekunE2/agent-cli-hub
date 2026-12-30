use super::*;
pub(super) fn state(row:&V)->&'static str{
    if row["pending"]==true{"확인 필요"}else if rows(&row["done"]).len()>=8{"수신 한도 도달"}
    else if row["lastSent"].is_number(){"전달 완료"}else{"수신 대기"}
}
fn set(c:&mut Room,row:&V,mut v:V)->Result<()>{
    if c.b["team"].is_object(){
        let data=&mut c.b["team"]["sessions"];
        if !data.is_object(){return Err(storage())}
        data[key(row)]=v;
    }else{
        let k=identity(&c.p["id"],row);
        let mut map=SUBS.lock().map_err(|_|storage())?;
        if !map.contains_key(&k){return Err(busy())}
        v["projectId"]=c.p["id"].clone();
        map.insert(k,v);
    }
    Ok(())
}
pub(super) fn reserve(c:&mut Room,row:&V,id:&V)->Result<()>{
    let mut entry=policy(c,row).ok_or_else(busy)?;
    let mut done=rows(&entry["done"]).to_vec();
    if done.contains(id)||done.len()>=8||entry["pending"]==true{return Err(busy())}
    done.push(id.clone());
    entry["done"]=V::Array(done);
    entry["pending"]=json!(true);
    entry["pendingId"]=id.clone();
    set(c,row,entry)
}
pub(in crate::projects::plan::collab) fn confirm(c:&mut Room,input:&V,received:bool)->Result<V>{
    let row=target::lookup(c,&input["row"])?;
    if row["startedAt"]!=input["row"]["startedAt"]{return Err(busy())}
    let mut entry=policy(c,&row).ok_or_else(busy)?;
    if entry["pending"]!=true||entry["pendingId"]!=input["message"]["id"]{return Err(busy())}
    if !received{
        let msg=rows(&c.b["messages"]).iter().find(|m|m["id"]==entry["pendingId"]).ok_or_else(busy)?;
        if !deliver::ready(c,&row)||!deliver::eligible(msg,&row,&entry){return Err(busy())}
    }else{
        entry["pending"]=json!(false);
        entry["pendingId"]=V::Null;
        entry["lastSent"]=json!(c.at);
        set(c,&row,entry)?;
    }
    Ok(json!({}))
}
