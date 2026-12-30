use super::*;

pub(super) fn save(pkg:Package,old:V,sources:V,auto:bool)->Result<V,Fail>{
    let _guard=guard::Write::enter()?;
    guard::check(&old,&sources,&pkg,auto)?;
    let updating=!old.is_null();
    if updating{backup::idle(&old,&pkg.app)?}
    let preserved=if updating{Some(backup::preserve(&pkg,&old)?)}else{None};
    let mut out=pkg.source.clone();
    out["id"]=pkg.app["id"].clone();
    out["updated"]=json!(updating);
    out["hasSetup"]=pkg.review["hasSetup"].clone();
    out["hubPlugin"]=pkg.review["hubPlugin"].clone();
    out["restartRequired"]=json!(!text(&out["hubPlugin"]).is_empty()||!text(&old["hubPlugin"]).is_empty());
    if pkg.review["hasSetup"]==true&&updating{guard::check(&old,&sources,&pkg,auto)?}
    out["setupRun"]=setup::run(&pkg)?;
    if updating&&pkg.review["hasSetup"]==true{backup::idle(&old,&pkg.app)?}
    let save=|store:&mut V|{
        if store["sources"]!=sources{return Err(conflict())}
        if auto{super::auto::policy(&old,&pkg.source)?}
        let apps=store["apps"].as_array_mut().ok_or_else(unavailable)?;
        let same=|a:&V|a["id"]==out["id"]||matches(a,text(&out["key"]));
        if updating{
            if apps.iter().filter(|a|same(a)).count()!=1{return Err(conflict())}
            let prev=apps.iter_mut().find(|a|**a==old).ok_or_else(conflict)?;
            *prev=pkg.app.clone();
        }else{
            if apps.iter().any(same){return Err(conflict())}
            apps.push(pkg.app.clone());
        }
        Ok(())
    };
    plugin::apply(&pkg,&old,||{
        if let Some(snapshot)=preserved{snapshot.verify()?}
        disk::write("apps.json",save).map(|_|())
    })?;
    let _=pkg.stage.keep();
    Ok(out)
}
