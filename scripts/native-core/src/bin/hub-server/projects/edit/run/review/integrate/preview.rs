use super::*;
pub(super) fn response(h:&Hub,p:&V,t:&V,mut v:V,remote:bool)->Output{
    let mut out=json!({"ok":true});
    if remote{
        v["ready"]=json!(false);
        v["files"]=json!([]);
        if v["reason"]==""{v["reason"]=json!("반영은 허브 PC에서 확인하세요.")}
        crate::library::remote::redact(&mut v,&h.auth.token);
    }else if v["ready"]==true{
        if v["already"]!=true&&v["batch"].is_null(){out["mergeCandidates"]=batch::candidates(p,t,&v);}
        out["confirmMerge"]=ticket::save(p,t,&v,"confirmMerge",V::Null)?;
    }else if let Some(target)=resolve::target(p,t,&v){
        out["resolver"]=view::pick(&target,"agent model");
        out["resolveMerge"]=ticket::save(p,t,&v,"resolveMerge",target)?;
    }
    if let Some(map)=v.as_object_mut(){map.remove("checkIds");}
    out["preview"]=v;
    Ok(out)
}
