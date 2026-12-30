use super::*;
pub(super) fn string(v:&Value,max:usize)->String{
    let mut units=0;
    text(v).chars().take_while(|c|{units+=c.len_utf16();units<=max}).collect()
}
fn image(v:&Value)->Option<String>{
    let s=text(v);
    if s.len()>500||s.contains('\\')||s.chars().any(char::is_control){return None}
    let url=reqwest::Url::parse(s).ok()?;
    (url.scheme()=="https"&&url.host_str().is_some()&&url.username().is_empty()&&url.password().is_none())
        .then(||s.to_owned())
}
pub(super) fn row(item:&Value,registry:&Value)->Value{
    let tags:Vec<_>=item["tags"].as_array().into_iter().flatten().filter(|v|v.is_string())
        .take(10).map(|v|string(v,40)).collect();
    let screenshots:Vec<_>=item["screenshots"].as_array().into_iter().flatten().filter_map(image).take(6).collect();
    json!({
        "name":string(&item["name"],120),"description":string(&item["description"],500),
        "author":string(&item["author"],120),"tags":tags,"ref":string(&item["ref"],80),
        "verified":item["verified"]==true,"registry":string(&registry["name"],120),
        "tagline":string(&item["tagline"],140),"category":string(&item["category"],40),
        "updated":string(&item["updated"],40),"added":string(&item["added"],40),
        "installs":item["installs"].as_u64().filter(|n|*n<=9_007_199_254_740_991),
        "featured":item["featured"]==true,"icon":image(&item["icon"]).unwrap_or_default(),
        "screenshots":screenshots,"requires":item.get("requires").filter(|v|v.is_object())
    })
}
pub(super) fn github(item:&Value,registry:&Value)->Option<Value>{
    let repo=super::repo(text(&item["repo"]))?;
    let mut row=self::row(item,registry);
    let asset=string(&item["asset"],200);
    let sha=text(&item["sha256"]);
    let key=if asset.is_empty(){repo.clone()}else{format!("{repo}:{asset}")};
    if row["name"]==""{row["name"]=json!(repo)}
    row["key"]=json!(key);
    row["repo"]=json!(repo);
    row["asset"]=json!(asset);
    row["private"]=json!(item["private"]==true);
    row["sha256"]=if sha.len()==64&&sha.bytes().all(|b|b.is_ascii_hexdigit()){
        json!(sha.to_ascii_lowercase())
    }else{json!("")};
    Some(row)
}
