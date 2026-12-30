use super::*;

async fn finish(t:&mut Task)->Result<(),Fail>{
    if t.lease.cancelled()||t.row["status"]=="error"||!t.row["reason"].is_null(){return Ok(())}
    let mut pending=Vec::new();
    let kind=text(&t.action["kind"]).to_owned();
    if kind=="local"{t.row["stdout"]=json!(model::answer(t).await?);}
    else if kind!="agent"{
        if t.action["id"]=="start"&&t.app["storeSource"].is_object()&&t.app["type"]=="url"{
            tokio::select!{
                result=runtime::started(&t.app)=>result?,
                _=async{while !t.lease.cancelled(){tokio::time::sleep(Duration::from_millis(100)).await}}=>return Ok(())
            }
        }
        let app=t.app.clone();
        let files=spawn_blocking(move||outputs::list(&app)).await.map_err(|_|unavailable())??;
        pending=pin::changed(t,&files);
        if let Some(v)=pending.first().filter(|row|rows(&files["views"]).contains(row)){
            t.row["outputView"]=v["name"].clone()
        }
        if t.row["scheduled"]==true{
            if let Some(file)=pending.first(){
                t.row["outputRef"]=file.clone();
                t.row["outputKind"]=if rows(&files["views"]).contains(file){"view"}else{"data"}.into();
            }
        }
        params::files(&mut t.vars,&files);
    }
    if !t.lease.seal(){return Ok(())}
    pin::save(t,pending).await;
    if let Some(target)=&t.target{
        let prompt=params::expand(text(&t.action["prompt"]),&t.vars,false)?;
        link::deliver(&t.hub,target,&prompt).await?;
        if kind=="agent"{t.row["stdout"]=json!("연결된 세션에 전달했습니다.")}
    }
    t.row["status"]=json!("ok");
    t.row["exitCode"]=json!(0);
    Ok(())
}

pub(super) async fn run(mut t:Task){
    let result=if let Some(cmd)=t.command.take(){
        let (back,result)=match spawn_blocking(move||{
            let result=process::run(&mut t,cmd);
            (t,result)
        }).await{Ok(v)=>v,Err(_)=>return};
        t=back;
        result
    }else{Ok(())};
    let result=match result{Ok(())=>finish(&mut t).await,err=>err};
    if t.lease.cancelled()||t.row["reason"]=="TIMEOUT"{
        t.row["status"]=json!("cancelled");
        if t.row["reason"].is_null(){t.row["reason"]=json!("CANCELLED")}
    }else if let Err((_,Json(e)))=result{
        t.row["stderr"]=e["error"].clone();
        t.row["status"]=json!("error");
        t.row["exitCode"]=json!(1);
    }
    t.row["finishedAt"]=json!(now());
    let _=spawn_blocking(move||{
        if t.row["scheduled"]==true&&t.row["status"]=="ok"&&t.row["outputRef"].is_object(){
            let kind=t.row["outputKind"].take();
            let file=t.row["outputRef"].take();
            if let Some(output)=crate::archive::record(&t.app,&t.row,text(&kind),&file){
                t.row["appOutput"]=output;
            }
        }
        if journal::save(&t).is_err(){eprintln!("App history: could not save final state")}
    }).await;
}
