use super::*;
pub(super) fn show(h:&Hub,b:&V,item:&V,answer:&V,input:&[V])->Output{
    let (_,d)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&d,b).map_err(deny)?;
    let p=&d["projects"][i];
    let t=&p["tasks"][j];
    let v=check::preview(p,t)?;
    if !ticket::matches(p,item)||item["cwd"]!=p["cwd"]||item["preview"]!=v||Some(&item["extra"])!=target(p,t,&v).as_ref(){
        return Err(changed())
    }
    let stage=Stage::new(text(&p["cwd"]),false).ok_or_else(blocked)?;
    let merge=Merge::read(&stage,&v,t,&h.auth.token).ok_or_else(blocked)?;
    if merge.input!=input{return Err(changed())}
    let mut result=merge.resolved(&stage,&v,t,answer,&h.auth.token).ok_or_else(blocked)?;
    let data=json!({"answer":answer,"tree":result["tree"],"target":item["extra"]});
    let key=ticket::save(p,t,&v,"confirmMerge",data)?;
    let mut parts=merge.input;
    for part in &mut parts{
        let r=rows(&answer["resolutions"]).iter().find(|r|r["id"]==part["id"]).ok_or_else(blocked)?;
        part["replacement"]=r["text"].clone();
    }
    for k in ["branch","head","commit","testCount"]{result[k]=v[k].clone()}
    result["sections"]=V::Array(parts);
    result["ready"]=true.into();
    Ok(json!({"ok":true,"preview":result,"confirmMerge":key}))
}
pub(in super::super) fn commit(h:&Hub,p:&V,t:&V,v:&V,extra:&V)->Option<String>{
    if target(p,t,v)?!=extra["target"]{return None}
    let dir=text(&p["cwd"]);
    let stage=Stage::new(dir,true)?;
    let merge=Merge::read(&stage,v,t,&h.auth.token)?;
    let result=merge.resolved(&stage,v,t,&extra["answer"],&h.auth.token)?;
    if result["tree"]!=extra["tree"]{return None}
    clean::commit(dir,v,text(&result["tree"]),"Integrate reviewed conflict resolution")
}
