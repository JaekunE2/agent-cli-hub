use super::*;
mod mutate;
pub use mutate::post;
static LOCK:Mutex<()>=Mutex::new(());
fn read(key:&str)->Result<(File,Vec<V>)> {
    let db=File::open(format!("data/direct-calls/{}.json",digest(key.as_bytes())))?;
    let list=match db.read()? {
        None=>vec![],
        Some(V::Array(v)) if v.iter().all(|r|r.is_object())=>v,
        _=>return Err(IO),
    };
    Ok((db,list))
}
fn live(row:&mut V) {
    if row["status"]!="running"{return}
    if let Ok(value)=jobs::find(text(&row["jobId"])).and_then(|c|c.view()) {
        *row=value;
    }else{
        row["status"]=json!("error");
        row["error"]=json!("Hub 재시작으로 진행 중이던 응답을 이어받을 수 없습니다.");
    }
}
fn write(file:File,mut list:Vec<V>)->Result<()> {
    for row in &mut list {
        if row["status"]=="running" && jobs::find(text(&row["jobId"])).is_err(){live(row)}
    }
    let (removed,rows):(Vec<_>,Vec<_>)=list.into_iter().partition(|r|r["status"]=="deleted");
    let (active,mut done):(Vec<_>,Vec<_>)=rows.into_iter().partition(|r|r["status"]=="running");
    done.sort_by_key(|r|num(&r["ts"]));
    let mut out=done.split_off(done.len().saturating_sub(30));
    out.extend(active);
    let n=removed.len().saturating_sub(60);
    out.extend(removed.into_iter().skip(n));
    file.save(&V::Array(out))
}
pub fn save(row:V,create:bool)->Result<()> {
    let scope=keys(&row)?;
    let Some(first)=scope.first().filter(|_|row["id"]!="") else{return Ok(())};
    let _lock=LOCK.lock().map_err(|_|IO)?;
    let (file,mut list)=read(first)?;
    if let Some(r)=list.iter_mut().find(|r|r["id"]==row["id"]) {
        if create || r["jobId"]!=row["jobId"] {return Err(CONFLICT)}
        *r=row;
    } else if create {list.push(row)}else{return Err(CONFLICT)}
    write(file,list)
}
pub fn update(scope:Vec<String>,q:Params)->Result<V> {
    let _lock=LOCK.lock().map_err(|_|IO)?;
    let (stamp,rev)=marks::rev(&scope)?;
    if q.get("directRev")==Some(&rev) {return Ok(json!({"ok":true,"directRev":rev}))}
    let mut map=HashMap::new();
    for key in &scope {
        for mut r in read(key)?.1 {
            if r["status"]=="deleted" {continue}
            live(&mut r);
            map.insert(text(&r["id"]).to_string(),r);
        }
    }
    let mut list:Vec<_>=map.into_values().collect();
    list.sort_by(|a,b|num(&a["ts"]).cmp(&num(&b["ts"])).then_with(||text(&a["id"]).cmp(text(&b["id"]))));
    cursor::update(stamp,rev,q,list)
}
