use super::*;

fn settings(raw:&V,old:&V,input:&V)->Result<V,Fail>{
    if !input.is_null()&&!input.is_object(){return Err(invalid())}
    let mut values=old["env"].as_object().cloned().unwrap_or_default();
    if let Some(input)=input.as_object(){values.extend(input.clone())}
    if let Some(mapping)=raw["renamedSettings"].as_object(){
        for (from,to) in mapping{
            if let Some(to)=to.as_str().filter(|k|!values.contains_key(*k)){
                if let Some(v)=values.remove(from){values.insert(to.into(),v);}
            }
        }
    }
    Ok(V::Object(values))
}

fn prepare(pkg:&mut Package,b:&V,old:&V)->Result<(),Fail>{
    if !rows(&pkg.review["unmet"]).is_empty(){return Err(bad("이 허브에서 설치 요구 사항을 충족하지 않습니다."))}
    let app=&mut pkg.app;
    if !old.is_null(){
        if old["storeSource"]["manifestId"]!=pkg.source["manifestId"]{return Err(conflict())}
        for k in ["id","createdAt","session","schedule"]{
            if !old[k].is_null(){app[k]=old[k].clone()}
        }
    }
    let input=settings(&pkg.raw,old,&b["settings"])?;
    app["env"]=manifest::accept(app,&input)?;
    app["storeSource"]=pkg.source.clone();
    Ok(())
}

pub(super) async fn commit(mut pkg:Package,b:V,old:V,sources:V,auto:bool)->Result<V,Fail>{
    prepare(&mut pkg,&b,&old)?;
    let mut result=spawn_blocking(move||persist::save(pkg,old,sources,auto)).await.map_err(|_|unavailable())??;
    if result["updated"]==true{
        let id=text(&result["id"]).to_string();
        let last=json!({"at":chrono::Utc::now().to_rfc3339(),"version":result["version"],
            "digest":result["digest"],"restartRequired":result["restartRequired"]});
        let recorded=disk::update("app-updates.json",move|db|{
            let entry=&mut db["apps"][&id];
            if !entry.is_object(){*entry=json!({"policy":"ask"})}
            for k in ["skip","available","autoError"]{entry[k]=V::Null}
            entry["lastUpdate"]=last;
            Ok(())
        }).await;
        if recorded.is_err(){result["warning"]=json!("업데이트는 저장했지만 알림 기록을 갱신하지 못했습니다.")}
    }
    Ok(result)
}
