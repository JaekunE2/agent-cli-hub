use super::*;
mod pairs;
mod view;
pub(super) mod probe;
pub use view::{public,endpoint};
const MASK:&str="••••••";
pub fn change(root:&Path,b:&V)->R<()>{
    let (f,mut map)=object(root.join("mcp/servers.json"))?;
    let n=name(b)?;
    let prev=&map[n];
    let action=s(b,"action");
    if b["createOnly"]==true && map.as_object().ok_or(IO)?.keys().any(|k|k.to_lowercase()==n.to_lowercase()){
        return Err(STALE)
    }
    if action=="delete"{
        map.as_object_mut().ok_or(IO)?.remove(n).ok_or(MISS)?;
        f.save(&map)?;
        probe::clear(root,n);
        return Ok(())
    }
    map[n]=proposed(n,b,prev)?;
    f.save(&map)?;
    probe::clear(root,n);
    Ok(())
}
pub(super) fn proposed(n:&str,b:&V,prev:&V)->R<V>{
    let action=s(b,"action");
    if !prev.is_null()&&!prev.is_object(){return Err(IO)}
    let mut next=prev.clone();
    if action=="targets"{
        if !next.is_object()||!b["targets"].is_array(){return Err(BAD)}
    }else if action=="save"{
        if next.is_null(){next=json!({"source":"vault"})}
        let mut url=s(b,"url").trim();
        let iso=s(b,"sessionIsolation")=="shared-isolated";
        if url.is_empty()&&iso{
            url=match n{"sequential-thinking"=>"http://127.0.0.1:4789/mcp/sequential-thinking",
                "chatgpt-dot"=>"http://127.0.0.1:4789/mcp",_=>""};
        }
        if url.is_empty(){pairs::stdio(&mut next,b,prev)?}else{pairs::http(&mut next,b,prev,url,iso)?}
        for key in ["autoEnable","lazy"]{
            next[key]=json!(b[key].as_bool().unwrap_or(prev[key]==true));
        }
        next["managed"]=json!(true);
    }else{return Err(BAD)}
    let mut selected=targets(b,true);
    if next["cliOnly"]==true{selected.as_array_mut().ok_or(BAD)?.retain(|id|id==&next["source"])}
    next["targets"]=selected;
    next["enabled"]=json!(b["enabled"]!=false);
    Ok(next)
}
