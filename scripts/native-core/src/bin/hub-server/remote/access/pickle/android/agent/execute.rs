use super::*;
mod step;
#[cfg(test)]pub(super) use step::validate;
pub(super) async fn run(run:&Run,c:Bridge,b:V,model:V)->Result<(&'static str,String)>{
    let initial=run.read(0);
    let goal=text(&initial["goal"]);
    let dry=b["dry_run"]==true;
    if c.status("jobs").await?["busy"]==true{return Err(BUSY)}
    if !dry&&!text(&b["start"]).is_empty(){
        c.launch(text(&b["start"])).await?;
        tokio::time::sleep(Duration::from_millis(1000)).await;
    }
    let mut same=0;
    let mut last=V::Null;
    let mut past=vec![];
    let max=initial["max_steps"].as_u64().ok_or(INVALID)?;
    for n in 1..=max{
        let observed=c.observe(text(&b["observe"])).await?;
        let image=if b["observe"]=="vision"{
            let bytes=c.snapshot("screen.jpg",&Params::from([("w".into(),"540".into())])).await?;
            if !(4500..=524288).contains(&bytes.len()){return Err(DENY)}
            *run.image.lock().map_err(|_|IO)?=Some(bytes.clone());
            Some(bytes)
        }else{None};
        let (a,input,output)=models::ask(&model,&observed,goal,&json!(past),image.as_deref()).await?;
        let action=text(&a["action"]);
        step::log(run,n,&a,input,output)?;
        if a["risk"]!="none"||action=="blocked"{return Err(DENY)}
        if action=="done"{
            if !dry&&b["home_on_finish"]==true{c.apply("key",&json!({"key":"home"}),None).await?;}
            return Ok(("done",text(&a["answer"]).into()))
        }
        let proposed=step::validate(&observed,&a)?;
        if last==proposed{same+=1}else{last=proposed.clone();same=1}
        if same>=4{return Ok(("blocked","같은 동작이 반복되어 중단했습니다.".into()))}
        if dry{
            run.view.lock().map_err(|_|IO)?["proposed"]=proposed;
            return Ok(("done","먼저 확인할 동작을 제안했습니다.".into()))
        }
        if action!="wait"{c.apply(action,&a,Some(&observed)).await?;}
        past.push(proposed);
        if past.len()>6{past.remove(0);}
        tokio::time::sleep(Duration::from_millis(1100)).await
    }
    Ok(("blocked","허용한 동작 횟수에 도달했습니다.".into()))
}
