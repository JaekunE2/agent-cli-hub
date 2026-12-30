use super::*;
pub(super) fn read(t:&V,key:&str)->Result<V>{
    let d=items(t)?;
    let entry=rows(&d["items"]).iter().find(|i|digest(&json!([i["path"]]))==key).ok_or(DENIED)?;
    let p=files::absolute(text(&entry["path"])).map_err(|_|DENIED)?;
    if !allowed(&p)||!profiles::clean(&p)||!p.starts_with(base()?.join("dot-outputs"))&&
        !query::folder(text(&t["cwd"])).is_ok_and(|root|p.starts_with(root)){return Err(DENIED)}
    let n=entry["size"].as_u64().ok_or(IO)?;
    let f=crate::archive::file::checked(&p,n).ok_or(DENIED)?;
    let mut data=vec![];
    f.take((LIMIT+1)as u64).read_to_end(&mut data).map_err(|_|IO)?;
    Ok(json!({"filename":entry["name"],"content":String::from_utf8_lossy(&data[..data.len().min(LIMIT)]),
        "truncated":data.len()>LIMIT}))
}
pub(super) fn search(b:&V,state:&V,terms:&[V])->Result<V>{
    let groups=rows(&b["groups"]);
    let q=text(&b["name"]).trim();
    if groups.is_empty()||groups.len()>10||groups.iter().any(|v|text(v).trim().is_empty())||
        q.is_empty()||q.chars().count()>160{return Err(INVALID)}
    let db=query::groups()?;
    let matches:Vec<_>=rows(&db["groups"]).iter().filter(|g|groups.iter().any(|v|["id","name"].iter()
        .any(|k|text(&g[k]).trim().to_lowercase()==text(v).trim().to_lowercase()))).collect();
    if matches.is_empty(){return Err(MISSING_TERM)}
    let target=b.get("termId").filter(|x|x.is_number()||!text(x).is_empty()).map(query::term).transpose()?;
    let a=&db["assignments"];
    let mut out=vec![];
    for t in terms.iter().filter(|t|target.as_ref().is_none_or(|v|v==&id(t))&&permitted(state,t)){
        let gid=a.get(format!("term:{}",id(t))).unwrap_or(&a[format!("sid:{}",text(&t["sessionId"]))]);
        let Some(g)=matches.iter().find(|g|g["id"]==*gid)else{continue};
        for mut v in list(t,q)?{
            v["target"]=label(t).into();v["termId"]=id(t).into();v["group"]=g["name"].clone();
            out.push(v);
            if out.len()>=30{return Ok(json!({"ok":true,"items":out,"limitReached":true}))}
        }
    }
    Ok(json!({"ok":true,"items":out}))
}
