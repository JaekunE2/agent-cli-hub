use super::*;
pub(super) async fn run(r:&mut Live,b:&V,id:&str)->Result<V>{
    let p=&mut r.player;
    let op=text(&b["op"]);
    let value=&b["value"];
    match op{
        "check"|"recipe"=>{
            let mut recipe=player::recipe(&json!({"entry":p.entry,"actions":b.get("replay").cloned()
                .unwrap_or_else(||json!(p.actions)),"expected":value}))?;
            if op=="recipe"{
                if p.actions.is_empty()||!r.scope["candidate"].is_null(){return Err(BAD)}
                return Ok(recipe)
            }
            if r.scope["record"]==true{recipe["videoId"]=json!(id)}
            recipe["styled"]=json!(p.styled());
            recipe["candidate"]=r.scope["candidate"].clone();
            if p.worker.is_some(){p.restart_worker().await?;}
            let results=p.check(&recipe,None).await?;
            let mut v=json!({"steps":p.actions.iter().map(|a|json!({"type":a["type"],"selector":a["selector"]})).collect::<Vec<_>>()});
            if r.scope["keep"]==true{
                v["report"]=reports::save(&p.key,&reports::id()?,&p.entry,&recipe,&results,&V::Null)?;
            }
            v["results"]=V::Array(results);
            return Ok(v)
        }
        "style"=>p.style(b).await?,
        "parent"=>p.parent(text(&b["selector"])).await?,
        "apply" if r.scope["candidate"].is_null()=>p.persist_css(text(&b["sheet"])).await?,
        "apply"=>return Err(StatusCode::FORBIDDEN),
        "reset"=>{p.reset_draft();p.actions.clear();p.show().await?}
        "size"=>{
            (p.width,p.height)=match text(value){"desktop"=>(1280,800),"mobile"=>(390,844),_=>return Err(BAD)};
            p.browser.size(p.width,p.height).await.map_err(|_|IO)?;
        }
        "click"|"pick"|"fill"=>interact(p,b).await?,
        "clearSelection"=>p.selected.clear(),
        "unpick"=>p.selected.retain(|k|b["selector"]!=*k),
        "frame"=>{},
        _=>return Err(StatusCode::NOT_IMPLEMENTED)
    }
    p.frame().await
}
pub(in super::super) async fn interact(p:&mut Player,b:&V)->Result<()>{
            let op=text(&b["op"]);
            if op=="fill"{return fill(p,&b["value"]).await}
            if op=="click"{p.browser.step=p.actions.len()+1}
            let x=b["x"].as_i64().filter(|&x|x>=0&&x<p.width as i64).ok_or(BAD)?;
            let y=b["y"].as_i64().filter(|&y|y>=0&&y<p.height as i64).ok_or(BAD)?;
            let t=p.browser.point(x,y).await.map_err(|_|BAD)?;
            if op=="pick"{
                p.pick(t.selector).await?;
            }else{
                if p.actions.len()>=30{return Err(BAD)}
                p.browser.press_at(x,y).await.map_err(|_|IO)?;
                p.actions.push(json!({"type":"click","selector":t.selector}))
            }
            Ok(())
}
async fn fill(p:&mut Player,value:&V)->Result<()>{
    if p.actions.len()>=30||value.as_str().is_none_or(|s|s.encode_utf16().count()>500){return Err(BAD)}
    let selector=text(&p.actions.last().ok_or(BAD)?["selector"]);
    let field=p.browser.find(selector).await.map_err(|_|BAD)?;
    p.browser.edit(&field,text(value)).await.map_err(|_|BAD)?;
    p.actions.push(json!({"type":"fill","selector":selector,"text":value}));
    Ok(())
}
