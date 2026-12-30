use super::*;
mod state;
pub(super) use state::uncertain;
pub(super) fn edit(path:&str,b:&V,terms:&[V],data:&mut V,pos:Option<usize>,head:versions::Base)->Result<(V,String,bool)>{
    let old=pos.map_or(&V::Null,|p|&data["projects"][p]);
    let id=if old.is_null(){
        if !text(&b["id"]).is_empty()||path!="/api/projects"||!b["revision"].is_null(){return Err(UNKNOWN)}
        crate::schedule_write::new_uuid().map_err(|_|IO)?
    }else{
        if b["revision"]!=old["revision"]{return Err(STALE)}
        text(&old["id"]).to_owned()
    };
    let life=path=="/api/projects/lifecycle";
    let mut next=if life{
        state::change(old,&data["links"][&id],text(&b["action"]))?
    }else if b.get("editVersionGoal").is_some(){
        versions::goal(old,b)?
    }else{
        draft::make(b,old,&id,terms,data,head)?
    };
    let changed=next!=*old;
    if changed{
        next["revision"]=json!(old["revision"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?);
        next["updatedAt"]=json!(now().max(old["updatedAt"].as_u64().unwrap_or(0).saturating_add(1)));
    }
    let mut row=portable::clean(&json!([next]),0).map_err(|_|INVALID)?["projects"][0].take();
    view::restore(&mut row,&next).ok_or(INVALID)?;
    links::apply(&mut row,&data["links"][&id],&links::hidden(&data["hidden"]).ok_or(IO)?).ok_or(IO)?;
    if changed{
        if next["cwd"]!=old["cwd"]{folder::ensure(text(&next["cwd"]))?}
        let list=data["projects"].as_array_mut().ok_or(IO)?;
        if let Some(i)=pos{list[i]=next}else{list.push(next)}
    }
    let value=if life{json!({"project":row})}else{json!({"project":row,"autoStarted":[]})};
    Ok((value,id,changed))
}
