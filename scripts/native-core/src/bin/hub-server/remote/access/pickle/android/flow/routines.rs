use super::*;
const FILE:&str="phone-routines.json";
pub(super) fn handle(h:&Hub,c:Bridge,m:&Method,op:&str,b:&V)->Result<Response>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let mut db=data(FILE)?;
    let key=&c.d.stamp;
    let mut items=rows(&db[key]).to_vec();
    if op=="routines"&&*m==Method::GET{
        let list:Vec<_>=items.iter().map(|v|json!({"name":v["name"],"count":rows(&v["steps"]).len()})).collect();
        return Ok(respond(Ok(json!({"routines":list}))))
    }
    if *m!=Method::POST||c.remote{return Err(DENY)}
    if op=="routines"{
        let name=text(&b["name"]);
        if !device::id(name)||guard::secret_text(name)||items.len()>=32{return Err(INVALID)}
        if items.iter().any(|v|v["name"]==name){return Err(COLLISION)}
        let steps=plan::compile(&b["steps"])?;
        if steps.iter().any(|s|s["op"]=="text"){return Err(DENY)}
        items.push(json!({"name":name,"steps":steps,"at":iso()}));
        db[key]=items.into();
        file(FILE)?.save(&db)?;
        return Ok(respond(Ok(json!({"ok":true,"name":name}))))
    }
    let name=op.strip_prefix("routines/").and_then(|s|s.strip_suffix("/run")).ok_or(INVALID)?;
    let cmd=items.into_iter().find(|v|v["name"]==name).ok_or(ABSENT)?;
    drop(_guard);
    agent::schedule(h,c,cmd)
}
