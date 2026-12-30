use super::*;
mod cache;

pub(super) fn attach(items:&mut [V],out:&str){
    let mut paths=HashMap::new();
    let mut parts=out.split('\0');
    while let Some(record)=parts.next(){
        let mut fields=record.splitn(3,'\t');
        let (Some(a),Some(b),Some(mut path))=(fields.next(),fields.next(),fields.next())else{continue};
        if path.is_empty(){
            let (Some(_),Some(to))=(parts.next(),parts.next())else{break};
            path=to;
        }
        paths.insert(path,(a,b));
    }
    for item in items{
        if item["status"]=="U"{continue}
        let Some(&(a,b))=paths.get(text(&item["path"]))else{continue};
        if a=="-"||b=="-"{item["binary"]=json!(true)}
        else if let (Ok(add),Ok(del))=(a.parse::<u64>(),b.parse::<u64>()){
            item["added"]=json!(add);item["removed"]=json!(del)
        }
    }
}
pub(super) fn bytes(root:&str,name:&str)->Result<Vec<u8>>{
    if !valid_file(name){return Err(INVALID)}
    let path=Path::new(root).join(name);
    if !files::directory(path.parent().ok_or(INVALID)?).unwrap_or(false){return Err(INVALID)}
    files::read(&path,512*1024).map_err(|_|(StatusCode::PAYLOAD_TOO_LARGE,"파일 크기 또는 형식을 확인하세요."))?.ok_or(STALE)
}
pub(super) fn fresh(root:&str,items:&mut [V]){
    for item in items.iter_mut().take(80){
        let name=text(&item["path"]);
        if !allowed(name){continue}
        match cache::count(root,name){
            Some(cache::Count::Binary)=>item["binary"]=json!(true),
            Some(cache::Count::Lines(n))=>{item["added"]=json!(n);item["removed"]=json!(0)}
            None=>{}
        }
    }
}
pub(super) fn allowed(path:&str)->bool{
    path.to_ascii_lowercase().split('/').all(|n|!matches!(n,".env"|".token"|"id_rsa"|"id_ed25519"|
        ".ssh"|".aws"|".gnupg"|".npmrc"|".git-credentials"|"credentials.json"|"auth.json"|"chbook-relay.json")&&
        !n.starts_with(".env.")&&![".pem",".key",".p12",".pfx"].iter().any(|e|n.ends_with(e)))
}
