use super::*;
mod args;
mod validate;
mod folder;
pub(super) mod lineage;
pub(super) mod env;
pub(super) use validate::check as validate;
pub(crate) fn terminal_kinds()->V{
    static KINDS:std::sync::LazyLock<V>=std::sync::LazyLock::new(||{
        let mut kinds=json!({});
        for key in ["claude","codex","agy","cursor"]{
            kinds[key]=json!(crate::store::link::resolve(key,json!([])).is_ok());
        }
        // Checking a WSL distribution starts wsl.exe. Leave that probe to explicit launches.
        for key in ["powershell","pwsh","cmd","gitbash"]{kinds[key]=json!(args::shell(key).is_ok())}
        kinds
    });
    KINDS.clone()
}
pub(super) fn parent(b:&V)->Option<String>{
    let resolve=|v:&V|v.as_str().filter(|s|!s.is_empty()).map(String::from).or_else(||v.as_u64().map(|n|n.to_string()));
    resolve(&b["parentTermId"]).or_else(||resolve(&b["windowParent"]["termId"]))
}
pub(super) fn spec(b:&V,parent:&V,stamp:Option<String>,port:u16)->ResultV{
    build(b,parent,stamp,port,folder::choose(b,parent)?)
}
pub(super) fn managed_resume(b:&V,parent:&V,stamp:Option<String>,port:u16)->ResultV{
    // Verify the source, but only the workspace selected by build() needs to exist.
    let request=build(b,parent,stamp,port,folder::source(b)?.into())?;
    if !request["meta"]["workspaceFolders"].is_object(){return Err(changed())}
    Ok(request)
}
pub(crate) fn wake_session(b:&V,t:&V,port:u16)->ResultV{
    validate(b,false)?;
    if b["kind"]!=t["agent"]||!matches!(text(&b["kind"]),"agy"|"claude"|"codex")||
        text(&b["resume"]).is_empty()||b["resume"]!=t["sessionId"]||b["skipPermissions"]==true||
        b["isolateWorktree"]==true||text(&t["cwd"]).is_empty(){return Err(invalid())}
    let dir=if b["kind"]=="agy"{folder::choose(&json!({"cwd":t["cwd"]}),&V::Null)?}
        else{folder::choose(b,&V::Null)?};
    let mut req=b.clone();
    if t["skipPermissions"]==true{req["skipPermissions"]=true.into()}
    build(&req,&V::Null,None,port,dir)
}
pub(super) fn account(b:&V)->&str{
    let raw=text(&b["account"]);
    if raw.strip_prefix("__cli__:")==b["kind"].as_str()&&b["kind"].is_string()||
        b["kind"]=="agy"&&raw=="agy-cli"{"default"}else{raw}
}
pub(crate) fn remote_args(b:&V,m:&mut V)->ResultV{
    args::cli(b,&mut String::new(),m)
}
pub(crate) fn terminal_id()->Result<String,Reply>{
    let id=auth::random().map_err(|_|invalid())?;
    id.as_bytes().chunks_exact(7).filter_map(|chunk|{
        let n=u32::from_str_radix(std::str::from_utf8(chunk).ok()?,16).ok()?;
        Some((100_000_000+n).to_string())
    }).find(|s|crate::sessions::available(s)).ok_or_else(changed)
}
fn build(b:&V,parent:&V,stamp:Option<String>,port:u16,cwd:PathBuf)->ResultV{
    let kind=text(&b["kind"]);
    let agent=matches!(kind,"codex"|"claude"|"agy"|"cursor");
    let mut sid=text(&b["resume"]).to_owned();
    let id=terminal_id()?;
    let mut m=json!({"cwd":cwd,"spawnedAt":crate::usage::millis(),"kind":kind});
    if let Some(stamp)=stamp{m["launchStamp"]=json!(stamp)}
    if !parent.is_null(){
        m["parentTermId"]=parent["id"].clone();
        m["parentStartedAt"]=parent["startedAt"].clone();
        let expected=text(&b["windowParent"]["sessionId"]);
        if !expected.is_empty()&&parent["sessionId"]!=expected{return Err(changed())}
    }
    if b["windowParent"].is_object(){
        let session=parent["sessionId"].as_str().unwrap_or_else(||text(&b["windowParent"]["sessionId"]));
        m["windowParent"]=json!({"termId":text(&parent["id"]),"sessionId":session});
    }
    let mut request=if agent{
        m["agent"]=json!(kind);
        let argv=args::cli(b,&mut sid,&mut m)?;
        if !sid.is_empty(){m["sessionId"]=json!(sid)}
        let req=crate::store::link::resolve(kind,argv)?;
        if !super::adapters::matches(kind,&req){return Err(invalid())}
        req
    }else{args::shell(kind)?};
    let title=text(&b["title"]).trim();
    m["title"]=if title.is_empty(){
        json!(match kind{"pwsh"=>"PowerShell 7","gitbash"=>"Git Bash","ubuntu"=>"Ubuntu (WSL)",_=>kind})
    }else{json!(title)};
    let account=account(b);
    if !account.is_empty()&&account!="default"{m["accountId"]=json!(account)}
    request["env"]=env::variables(&id,kind,account,port)?;
    if kind=="claude"&&b["readOnly"]!=true{crate::sessions::hooks::configure(&mut request)}
    if kind=="codex"&&!sid.is_empty()&&
        !crate::history::bind::same_profile(&sid,request["env"]["CODEX_HOME"].as_str()){
        return Err(error("PROFILE_MISMATCH","기존 대화를 만든 Codex 계정을 선택하세요."))
    }
    request["id"]=json!(id);
    request["cwd"]=json!(cwd);
    request["meta"]=m;
    crate::workspace::prepare(&mut request,b)?;
    Ok(request)
}
