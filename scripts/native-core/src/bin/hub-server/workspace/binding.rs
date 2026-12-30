use super::*;
pub fn bind(input:&V,n:u64)->Result<V>{
    store::fields(input,&["primaryCwd","referenceDirs"],&["revision"])?;
    let dirs=input["referenceDirs"].as_array().filter(|r|r.len()<=16).ok_or(INVALID)?;
    let root=if input["primaryCwd"].is_null(){V::Null}else{inspect(&input["primaryCwd"])?};
    let mut refs:Vec<V>=vec![];
    for dir in dirs{
        let r=inspect(dir)?;
        if let Some(prior)=std::iter::once(&root).chain(&refs).find(|p|p["key"]==r["key"]){
            if prior["identity"]!=r["identity"]{return Err("AMBIGUOUS_FOLDER")}
        }else{refs.push(r)}
    }
    Ok(json!({"revision":n,"primary":root,"refs":refs}))
}
fn classify(state:&V,b:&V)->V{
    if folder::current(b).is_none(){return json!({"path":b["path"],"state":"unknown","trustId":null})}
    // Existing, local directories are trusted by default. The registry adds provenance.
    for (depth,dir) in Path::new(text(&b["key"])).ancestors().enumerate(){
        let Some(k)=dir.to_str()else{break};
        if let Some(rule)=list(&state["trustedFolders"]).iter().find(|r|r["binding"]["key"]==k&&
            (depth==0||r["includeDescendants"]==true)&&folder::current(&r["binding"]).is_some()){
            return json!({"path":b["path"],"state":"trusted","trustId":rule["id"],"trustPath":rule["binding"]["path"]})
        }
    }
    json!({"path":b["path"],"state":"trusted","trustId":null})
}
pub fn trust(state:&V,b:&V,refs:&[V])->V{
    let primary=if b.is_null(){V::Null}else{classify(state,b)};
    let refs=refs.iter().map(|v|classify(state,v)).collect::<Vec<_>>();
    let known=primary["state"]=="trusted"&&refs.iter().all(|v|v["state"]=="trusted");
    json!({"state":if known{"trusted"}else{"unknown"},"primary":primary,"refs":refs})
}
