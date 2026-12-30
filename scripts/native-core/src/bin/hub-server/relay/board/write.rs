use super::*;
pub async fn run(h:HeaderMap,b:V,reissue:bool)->Reply{
    let _guard=lock(&h)?;
    let old=settings::load().await.ok_or_else(unavailable)?;
    let mut c=old.clone();
    if !b.is_object(){return Err(invalid())}
    for k in ["displayName","sessionLabel"]{
        if let Some(v)=b.get(k){c[k]=json!(v.as_str().ok_or_else(invalid)?.trim().chars().take(40).collect::<String>())}
    }
    for k in ["url","adapter"]{
        if let Some(v)=b.get(k){c[k]=v.clone()}
    }
    adapter::apply(&mut c).ok_or_else(invalid)?;
    if reissue{
        c["hubId"]=json!(settings::id().ok_or_else(unavailable)?);
        c["issuedAt"]=json!(settings::now());
    }
    let changed=c["url"]!=old["url"]||c["adapter"]!=old["adapter"];
    if changed||reissue{c["syncedAt"]=V::Null}
    let connected=c["url"]!="";
    let verify=connected&&b["verifyConnection"]==true;
    if verify{
        if c["displayName"]==""{return Err(error(Code::BAD_REQUEST,"접속 명칭을 입력하세요."))}
        if changed{
            let result=remote::check(&c).await.ok_or_else(failed)?;
            if result["channels"].as_array().unwrap().iter().any(|ch|ch["skipped"]!=0&&ch["count"]==0){
                return Err(failed())
            }
        }
    }
    let synced=connected&&remote::sync(&mut c).await.is_some();
    if verify&&!synced{return Err(failed())}
    let stored=settings::store(old,c).await.ok_or_else(unavailable)?;
    Ok(Json(adapter::view(stored,synced,connected&&!synced)))
}
