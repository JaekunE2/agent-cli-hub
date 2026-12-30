use super::*;
pub(in crate::remote::access::pickle) fn info(cfg:&V)->Result<V>{
    let mut d=db()?;
    d["mode"]=cfg["sessions"].clone();d["cwd"]=cfg["sessionCwd"].clone();d["shareAll"]=cfg["shareAll"].clone();
    Ok(d)
}
pub(in crate::remote::access::pickle) fn admin(h:&Hub,op:&str,b:&V)->Result<V>{
    if op=="sessions/decide"{
        return Ok(json!({"ok":true,"request":request::decide(h,text(&b["id"]),b["ok"].as_bool().ok_or(INVALID)?)?}))
    }
    if op=="sessions/share"&&b.get("all").is_none(){
        let term=text(&b["term"]);
        if !tasks::term(term){return Err(INVALID)}
        let on=b["on"].as_bool().ok_or(INVALID)?;
        let t=live(h)?.into_iter().find(|v|label(v)==term);
        if on&&t.is_none(){return Err(ABSENT)}
        return update(h,|d|{
            for k in ["grants","excluded"]{
                let mut v=rows(&d[k]).to_vec();
                v.retain(|g|g["term"]!=term);
                if (k=="grants")==on{if let Some(t)=&t{v.push(grant::row(t,"user"))}}
                d[k]=v.into()
            }
            Ok(json!({"ok":true,"grants":d["grants"]}))
        })
    }
    let _lock=WRITE.lock().map_err(|_|IO)?;
    let f=file("override.json")?;
    let mut v=data("override.json")?;
    match op{
        "sessions/share"=>v["shareAll"]=b["all"].as_bool().ok_or(INVALID)?.into(),
        "sessions/mode"=>{
            if let Some(k)=b.get("mode"){
                if !matches!(text(k),"off"|"ask"|"on"){return Err(INVALID)}
                v["sessions"]=k.clone();
            }
            if let Some(s)=b["cwd"].as_str(){
                if s.is_empty(){v.as_object_mut().unwrap().remove("sessionCwd");}
                else{v["sessionCwd"]=json!(launch::folder(s)?)}
            }
        }
        _=>return Err(ABSENT),
    }
    f.save(&v)?;
    Ok(json!({"ok":true,"mode":v["sessions"],"cwd":v["sessionCwd"],"shareAll":v["shareAll"]}))
}
