use super::*;
fn name(b:&V)->Result<V>{
    let s=text(&b["name"]).trim();
    if s.is_empty()||s.chars().any(|c|c.is_control()){return Err((Code::BAD_REQUEST,"그룹 이름을 입력하세요."))}
    Ok(json!(cut(s,60)))
}
pub(super) fn new(b:&V,id:&str,n:usize)->Result<V>{
    let colors=["#3b82f6","#10b981","#f59e0b","#8b5cf6","#ec4899","#64748b"];
    let c=text(&b["color"]);
    Ok(json!({"id":id,"name":name(b)?,"color":if color(c){c}else{colors[n%colors.len()]},"createdAt":now()}))
}
pub(crate) fn resources(rows:&V)->V{
    V::Array(list(rows).iter().enumerate().filter_map(|(i,r)|{
        let field=|k:&str,n|cut(text(&r[k]).trim(),n);
        let mut host=field("hostId",40);
        if host.is_empty(){host="local".into()}
        let path=field("path",260);
        let note=field("note",140);
        if path.is_empty()&&note.is_empty()&&host=="local"{return None}
        let role=match text(&r["role"]){s@("workspace"|"model"|"server"|"program"|"other")=>s,_=>"dataset"};
        let mut id=field("id",40);
        if id.is_empty(){id=format!("gres-{i}")}
        Some(json!({"id":id,"hostId":host,"role":role,"path":path,"note":note}))
    }).take(30).collect())
}
pub(super) fn existing(data:&mut V,b:&V,remote:bool)->Result<Option<String>>{
    let id=text(&b["id"]);
    let rows=data["groups"].as_array_mut().ok_or(IO)?;
    let i=rows.iter().position(|g|g["id"]==id).ok_or(NOT_FOUND)?;
    let g=&mut rows[i];
    match text(&b["action"]){
        "rename"=>{
            g["name"]=name(b)?;
            if color(text(&b["color"])){g["color"]=b["color"].clone()}
        }
        "mute-completion"=>g["muteCompletion"]=json!(b["muted"].as_bool().ok_or(INVALID)?),
        "toggle-hidden"=>g["hidden"]=json!(b["hidden"].as_bool().unwrap_or(g["hidden"]!=true)),
        "set-resources"=>{
            if remote{return Err(DENIED)}
            if !b["resources"].is_array(){return Err(INVALID)}
            g["resources"]=resources(&b["resources"]);
        }
        "delete"=>{
            rows.remove(i);
            data["assignments"].as_object_mut().ok_or(IO)?.retain(|_,v|*v!=id);
            data["groupOrders"].as_object_mut().ok_or(IO)?.remove(id);
            return Ok(None)
        }
        _=>return Err(INVALID)
    }
    Ok(Some(id.into()))
}
