use super::*;
mod config;
mod live;
mod balance;
pub(crate) mod actions;
pub(super) use config::save;
pub(crate) use actions::router;

fn installed(name:&str)->bool{
    let found=actions::find_python_script_exe(name);
    Path::new(&found).is_absolute()
        &&crate::history::files::plain(Path::new(&found)).is_some_and(|m|m.is_file())
}
fn cli()->V{json!({"colab":installed("colab"),"gflow":installed("gflow")})}

fn item(key:&str,row:&V,tools:&V)->V{
    let cfg=config::view(key,row);
    let bq=!text(&cfg["bqProject"]).is_empty()&&!text(&cfg["bqTable"]).is_empty();
    json!({"email":key,
        "colab":{"ok":false,"cliInstalled":tools["colab"],"needsSetup":cfg["colabConnected"]!=true,
            "error":(cfg["colabConnected"]==true).then_some("연결됨 · 사용량 미수신")},
        "flow":{"ok":false,"cliInstalled":tools["gflow"],"needsSetup":true},
        "devCredits":{"ok":false,"tier":cfg["tier"],"monthlyUsd":cfg["monthlyUsd"],
            "bqConfigured":bq,"needsSetup":!bq||cfg["adcConfigured"]!=true,
            "error":(bq&&cfg["adcConfigured"]==true).then_some("연결됨 · 사용량 미수신")},
        "config":cfg})
}

pub(super) fn get(args:&V,relay:bool)->Result<V>{
    if relay{return Err(StatusCode::FORBIDDEN)}
    let cfg=policy::load(CONFIG).ok_or(IO)?;
    let mut accounts=json!({});
    let tools=cli();
    let mut keys=std::collections::BTreeSet::new();
    let mut target=policy::load(CACHE).and_then(|q|email(text(&q["account"])));
    if let Some(raw)=args["email"].as_str(){target=Some(email(raw).ok_or(BAD)?);}
    if let Some(key)=&target{keys.insert(key.clone());}
    if let Some(map)=cfg.as_object(){keys.extend(map.keys().filter_map(|k|email(k)).take(64))}
    if let Ok(dir)=std::fs::read_dir("data/google-profiles"){
        for entry in dir.flatten().take(64){
            if entry.file_type().is_ok_and(|t|t.is_dir()){
                if let Some(key)=entry.file_name().to_str().and_then(email){keys.insert(key);}
            }
        }
    }
    for key in keys{accounts[&key]=item(&key,&cfg[&key],&tools)}
    let mut out=json!({"ok":true,"accounts":accounts,"cli":tools,"stale":true,"refreshing":false,"fetchedAt":0});
    if let Some(key)=target{live::attach(&mut out,key,args.get("force").is_some());}
    Ok(out)
}
