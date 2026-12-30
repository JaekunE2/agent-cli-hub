use super::*;
mod create;
pub fn live(a:&V)->bool{
    a["source"]=="auto"||a["type"]=="claude-desktop"||
        ["credentialsPath","authPath","localDb"].iter().any(|k|!text(&a[*k]).is_empty())
}
pub fn private(a:&V)->bool{
    live(a)||["keyPath","tokenPath","configPath"].iter().any(|k|!text(&a[*k]).is_empty())
}
pub fn public(a:&V)->V{
    let mut out=json!({});
    for k in ["id","type","label","source","monthlyCredits","monthlyBudget","owner","refresh","accountId","accountUuid",
        "credentialsPath","authPath","keyPath","tokenPath","configPath"]{
        if let Some(v)=a.get(k).filter(|v|!v.is_object()&&!v.is_array()){out[k]=v.clone()}
    }
    for k in ["sessionToken","accessToken","adminKey","token","apiKey"]{
        if !text(&a[k]).is_empty(){out[k]=json!("••••")}
    }
    out
}
pub fn detect(en:bool)->Vec<V>{
    let mut found=vec![];
    for (kind,key,dir,file,field,label) in [
        ("claude","CLAUDE_CONFIG_DIR","~/.claude",".credentials.json","credentialsPath","Claude Code"),
        ("codex","CODEX_HOME","~/.codex","auth.json","authPath","ChatGPT / Codex")
    ]{
        let path=env::var_os(key).map(PathBuf::from).unwrap_or_else(||expand(dir)).join(file);
        if path.is_file(){
            let suffix=lang(en,"이 PC","this PC");
            found.push(json!({"id":format!("auto-{kind}"),"type":kind,"source":"auto","refresh":false,
                "label":format!("{label} ({suffix})"),(field):path}));
        }
    }
    found
}
pub fn edit(cfg:&mut V,m:&str,path:&str,b:V,share:bool)->Result<(u16,V)>{
    if (m,path)==("PUT","/api/settings"){
        if b["autoDetect"].is_boolean(){cfg["autoDetect"]=b["autoDetect"].clone()}
        return Ok((200,json!({"autoDetect":cfg["autoDetect"]})))
    }
    let list=cfg["accounts"].as_array_mut().unwrap();
    if (m,path)==("POST","/api/accounts"){
        let a=create::new(&b,share)?;
        let out=public(&a);
        list.push(a);
        return Ok((201,out))
    }
    if let ("DELETE",Some(id))=(m,path.strip_prefix("/api/accounts/")){
        let n=list.len();
        list.retain(|a|a["id"]!=id||share&&private(a));
        if n>list.len(){return Ok((200,json!({"ok":true})))}
    }
    Ok((404,json!({"error":"not found"})))
}
