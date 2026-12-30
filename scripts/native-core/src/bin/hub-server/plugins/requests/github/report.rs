use super::*;
fn status(v:&V)->Option<&'static str>{
    Some(match text(v){
        "open"=>"대기","doing"=>"진행 중","done"=>"완료","dropped"=>"취소","blocked"=>"막힘 (확인 필요)",_=>return None
    })
}
fn patch(row:&V)->Option<V>{
    Some(match text(&row["status"]){
        "open" if row["gh"]["state"]=="closed"=>json!({"state":"open"}),
        "done"=>json!({"state":"closed","state_reason":"completed"}),
        "dropped"=>json!({"state":"closed","state_reason":"not_planned"}),
        _=>return None
    })
}
pub(in crate::plugins::requests) async fn submit(h:Hub,row:V,note:String)->Result<()>{
    let _access=ACCESS.lock().await;
    let id=text(&row["id"]).to_owned();
    let label=status(&row["status"]).ok_or(BAD)?;
    let target=row.clone();
    let opt=task(move||{
        let opt=setting(&config()?)?;
        let (_,db)=load()?;
        if opt["repo"]!=target["gh"]["repo"]||db["items"][locate(&db,&id)?]!=target{return Err(CONFLICT)}
        Ok(opt)
    }).await?;
    let n=row["gh"]["number"].as_u64().filter(|v|*v>0).ok_or(BAD)?;
    let id=text(&row["id"]);
    let mut body=format!("{MARK}\n**관제 {id}: {label}**");
    if !note.is_empty(){body.push_str("\n\n");body.push_str(&crate::redaction::clean(&note,&h.auth.token))}
    let remote=fetch::Client::open(&opt,true).await;
    let update=patch(&row);
    let result=async{
        remote.call("POST",&format!("/{n}/comments"),Some(json!({"body":body}))).await?;
        if let Some(p)=&update{remote.call("PATCH",&format!("/{n}"),Some(p.clone())).await?;}
        Ok::<(),Failure>(())
    }.await;
    task(move||{
        let _guard=WRITE.lock().map_err(|_|IO)?;
        let (file,mut db)=load()?;
        let i=locate(&db,text(&row["id"]))?;
        let it=&mut db["items"][i];
        if it["gh"]["number"]!=n||it["gh"]["repo"]!=opt["repo"]{return Err(CONFLICT)}
        if let Err(e)=result{it["gh"]["error"]=json!(e.1)}
        else{
            it["gh"]["error"]=V::Null;
            if let Some(p)=update{it["gh"]["state"]=p["state"].clone()}
        }
        save(&h,&file,&db)
    }).await
}
