use super::*;
fn bounds(e:&V)->Option<[i64;4]>{
    let a=&e["bounds"];
    let v=[a[0].as_i64()?,a[1].as_i64()?,a[2].as_i64()?,a[3].as_i64()?];
    (v[0]<v[2]&&v[1]<v[3]&&v.iter().all(|x|(-100000..100000).contains(x))).then_some(v)
}
fn confirm(s:&str)->bool{
    matches!(&*s.trim().to_ascii_lowercase(),"확인"|"예"|"네"|"동의"|"계속"|"다음"|"완료"|"승인"|"진행"|"ok"|"yes"|"confirm"|"continue"|"next"|"done"|"agree"|"allow")
}
pub(super) fn point(o:&V,b:&V)->Result<V>{
    let all=rows(&o["elements"]);
    let name=text(&b["text"]);
    let indexed=b["i"].as_u64();
    let (x,y)=if indexed.is_some()||!name.is_empty(){
        let mut hits=all.iter().filter(|e|if indexed.is_some(){e["i"]==b["i"]}else{
            [text(&e["text"]),text(&e["desc"])].contains(&name)
        });
        let hit=hits.next().ok_or(BLOCKED)?;
        if hits.next().is_some(){return Err(BLOCKED)}
        if o["web"]==true{
            let label=label(hit);
            if indexed.is_none()||text(&hit["text"]).is_empty()||danger(&label)||
                confirm(text(&hit["text"]))||hit["type"]=="submit"{return Err(BLOCKED)}
            return Ok(json!({"i":hit["i"],"expect":clean(text(&hit["text"]),30),"dialog":"leave"}))
        }
        (hit["x"].as_i64().ok_or(BLOCKED)?,hit["y"].as_i64().ok_or(BLOCKED)?)
    }else{(b["x"].as_i64().ok_or(BLOCKED)?,b["y"].as_i64().ok_or(BLOCKED)?)};
    if x<0||y<0{return Err(BLOCKED)}
    let hit=all.iter().filter(|e|e["clickable"]==true||e["editable"]==true)
        .filter_map(|e|Some((e,bounds(e)?)))
        .filter(|(_,v)|v[0]<=x&&x<v[2]&&v[1]<=y&&y<v[3])
        .min_by_key(|(_,v)|(v[2]-v[0])*(v[3]-v[1])).ok_or(BLOCKED)?;
    let (el,p)=hit;
    if indexed.is_some()&&el["i"]!=b["i"]{return Err(BLOCKED)}
    let mut named=!label(el).is_empty();
    if danger(&label(el)){return Err(BLOCKED)}
    for e in all{
        let s=label(e);
        if confirm(text(&el["text"]))&&danger(&s){return Err(BLOCKED)}
        if bounds(e).is_some_and(|v|v[0]>=p[0]&&v[1]>=p[1]&&v[2]<=p[2]&&v[3]<=p[3]){
            if danger(&s){return Err(BLOCKED)}
            named|=!s.is_empty()
        }
    }
    if !named{return Err(BLOCKED)}
    Ok(json!({"x":x,"y":y}))
}
