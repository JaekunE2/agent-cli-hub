use super::*;
use crate::schedule::storage::digest;
mod view;
mod restore;
pub(super) use restore::Checkpoint;

pub(super) fn review(root:&Path,key:&str,b:&V,token:&str)->R<Option<V>>{
    if b.get("preview").is_none()&&b.get("updateProof").is_none(){return Ok(None)}
    let n=name(b)?;
    let mut request=b.clone();
    let fields=request.as_object_mut().ok_or(BAD)?;
    fields.remove("preview");fields.remove("updateProof");
    let (before,after)=if key=="skill"&&b["action"]=="save"{
        let (_,m)=object(root.join("manifest.json"))?;
        let old=&m["skills"][n];
        let dir=root.join("skills").join(n);
        let body=match text(&dir.join("SKILL.md"))?{
            Some(body)=>body,
            None if b.get("content").is_none()=>String::new(),
            None=>return Err(MISS)
        };
        if b.get("baseContent").is_some_and(|s|s!=&body){return Err(STALE)}
        let snapshot=check::snapshot::get(&dir,false)?;
        let other=snapshot.files.iter().filter(|(p,_)|p!=Path::new("SKILL.md"))
            .map(|(p,v)|json!([p,v.as_deref().map(digest)])).collect::<Vec<_>>();
        let extra=digest(json!(other).to_string().as_bytes());
        let mut next=old.clone();
        next["enabled"]=json!(b["enabled"]!=false);
        next["targets"]=targets(b,true);
        if let Some(ids)=b.get("requiredMcps"){next["requiredMcps"]=ids.clone()}
        (view::describe(old,Some(&body),&extra,token),
            view::describe(&next,Some(b["content"].as_str().unwrap_or(&body)),&extra,token))
    }else if key=="mcp"{
        let (_,map)=object(root.join("mcp/servers.json"))?;
        let old=map.get(n).ok_or(MISS)?;
        let next=mcp::proposed(n,b,old)?;
        (view::describe(old,None,"",token),view::describe(&next,None,"",token))
    }else{return Err(BAD)};
    let stamp=digest(json!([root,key,request,before,after]).to_string().as_bytes());
    if b["preview"]==true{
        let proof=sync::ticket::issue(stamp)?;
        return Ok(Some(json!({"ok":true,"before":before,"after":after,"updateProof":proof})))
    }
    sync::ticket::consume(s(b,"updateProof"),&stamp)?;
    Ok(None)
}
