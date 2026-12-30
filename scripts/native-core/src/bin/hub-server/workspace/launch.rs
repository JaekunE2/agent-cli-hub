use super::*;
mod args;
pub(super) fn prepare(req:&mut V,b:&V)->Result<()>{
    let id=text(&b["resume"]);
    let key=format!("session:{}:{id}",text(&b["kind"]));
    let input=b.get("folders");
    if input.is_none()&&(id.is_empty()||!Path::new(store::FILE).try_exists().map_err(|_|IO)?){return Ok(())}
    let (_,state)=store::open()?;
    let old=&state["sessionFolders"][&key];
    if input.is_none()&&old.is_null(){return Ok(())}
    if b["skipPermissions"]==true{return Err("FOLDERS_PERMISSION_BYPASS")}
    if b["isolateWorktree"]==true||b["fork"]==true{return Err("FOLDERS_UNSUPPORTED")}
    let row=if let Some(input)=input{
        if input.get("revision").is_some(){return Err(INVALID)}
        let n=if old.is_null(){1}else{old["revision"].as_u64().filter(|n|*n<9_007_199_254_740_991).ok_or(IO)?+1};
        binding::bind(input,n)?
    }else{old.clone()};
    let refs=row["refs"].as_array().filter(|v|v.len()<=16).ok_or(IO)?;
    let primary=&row["primary"];
    if !row["revision"].is_u64()||binding::trust(&state,primary,refs)["state"]!="trusted"{return Err("FOLDER_UNTRUSTED")}
    if (b.get("readOnly").is_some()||input.is_some()&&!text(&b["cwd"]).is_empty())&&
        inspect(&req["cwd"])?["identity"]!=primary["identity"]{return Err("WORKSPACE_MISMATCH")}
    let dirs:Vec<_>=refs.iter().map(|v|v["path"].clone()).collect();
    let method=args::apply(req,&dirs)?;
    req["cwd"]=primary["path"].clone();
    req["meta"]["cwd"]=primary["path"].clone();
    let target=scope::native(&req["meta"]);
    req["meta"]["workspaceFolders"]=json!({
        "nativeKey":target,"row":row,"pending":input.is_some(),"previous":old["revision"],
        "applied":{"method":method,"primaryCwd":primary["path"],"referenceDirs":dirs,
        "observedAt":crate::usage::millis(),"revision":row["revision"]}
    });
    Ok(())
}
