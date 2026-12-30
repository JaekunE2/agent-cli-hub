use super::{V,json,config};
pub fn apply(v:&mut V)->Option<()>{
    v["url"]=json!(config::endpoint(v.get("url").map_or(Some(""),V::as_str)?)?);
    let a=&v["adapter"];
    v["adapter"]=if a.is_null()||a=="chbook"||a["kind"]=="chbook"{json!({"kind":"chbook"})}
    else{
        if a["kind"]!="custom"{return None}
        let mut out=json!({"kind":"custom"});
        for k in ["health","identity","posts","replies"]{
            let s=a[k].as_str()?.trim();
            if s.len()>160||s.strip_prefix('/')?.split('/').any(|p|p.is_empty()||
                !p.bytes().all(|b|b.is_ascii_alphanumeric()||b"-_".contains(&b))){return None}
            out[k]=json!(s);
        }
        out
    };
    Some(())
}
pub fn route(v:&V,k:&str)->Option<String>{
    let route=if v["adapter"]["kind"]=="custom"{v["adapter"][k].as_str()?}
    else{match k{"health"=>"/api/health","identity"=>"/api/identity/issue","posts"=>"/api/posts","replies"=>"/replies",_=>return None}};
    Some(route.into())
}
pub fn url(v:&V,k:&str)->Option<String>{
    let base=v["url"].as_str().filter(|s|!s.is_empty())?;
    Some(format!("{base}{}",route(v,k)?))
}
pub fn scope(v:&V)->String{
    let base=v["url"].as_str().unwrap_or("");
    if !base.is_empty()&&v["adapter"]["kind"]=="custom"{format!("{base}#{}",v["adapter"])}
    else{base.to_owned()}
}
pub fn view(mut cfg:V,synced:bool,error:bool)->V{
    if apply(&mut cfg).is_none(){cfg["url"]=json!("");cfg["adapter"]=json!({"kind":"chbook"})}
    let mut out=json!({"ok":true,"synced":synced,"launchUrl":"","syncError":null});
    if error{out["syncError"]=json!("CHBook 등록 응답을 확인하세요.")}
    for k in ["url","adapter","hubId","issuedAt","displayName","pcName","envSummary","sessionLabel","syncedAt"]{
        if cfg[k].is_string()||k=="adapter"{out[k]=cfg[k].clone()}
    }
    if let Ok(mut u)=reqwest::Url::parse(cfg["url"].as_str().unwrap_or("")){
        for (k,field) in [("hubId","hubId"),("name","displayName"),("env","envSummary")]{
            if let Some(v)=out[field].as_str().filter(|s|!s.is_empty()){u.query_pairs_mut().append_pair(k,v);}
        }
        out["launchUrl"]=json!(u.to_string());
    }
    out
}
