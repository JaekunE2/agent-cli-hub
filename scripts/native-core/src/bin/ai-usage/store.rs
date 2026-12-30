use super::*;
mod account;
pub use account::{live,private,public,detect};
pub fn read(file:&Path)->Result<V>{
    let s=fs::read_to_string(file).map_err(|_|"cannot read local configuration")?;
    serde_json::from_str::<V>(s.trim_start_matches('\u{feff}')).ok().filter(V::is_object)
        .ok_or_else(||"invalid configuration JSON".into())
}
fn optional(path:&Path)->Result<V>{
    if path.try_exists().map_err(|_|"cannot check configuration")?{read(path)}else{Ok(json!({}))}
}
pub fn save(file:&Path,data:&V)->Result<()>{
    fn write(file:&Path,data:&V)->std::io::Result<()>{
        let mut f=tempfile::NamedTempFile::new_in(file.parent().unwrap_or(Path::new(".")))?;
        f.write_all(&serde_json::to_vec_pretty(data)?)?;
        f.persist(file)?;
        Ok(())
    }
    write(file,data).map_err(|_|"configuration write failed".into())
}
pub fn config(state:&App)->Result<V>{
    let mut cfg=optional(&state.dir.join("accounts.json"))?;
    if cfg.get("accounts").is_none(){cfg["accounts"]=json!([])}
    if !cfg["accounts"].is_array(){return Err("invalid account list".into())}
    cfg["autoDetect"]=json!(cfg["autoDetect"]!=false);
    Ok(cfg)
}
pub async fn change(s:&App,m:&str,path:&str,b:V)->Result<(u16,V)>{
    let _lock=s.write.lock().await;
    if (m,path)==("PUT","/api/memo"){
        let id=text(&b["id"]);
        if id.is_empty(){return Err("id required".into())}
        let memo:String=text(&b["memo"]).chars().take(2000).collect();
        let file=s.dir.join("memos.json");
        let mut memos=optional(&file)?;
        if memo.is_empty(){memos.as_object_mut().unwrap().shift_remove(id);}
        else{memos[id]=json!(memo)}
        save(&file,&memos)?;
        return Ok((200,json!({"ok":true,"memo":memo})))
    }
    let mut cfg=config(s)?;
    let out=account::edit(&mut cfg,m,path,b,s.share)?;
    if out.0<300{save(&s.dir.join("accounts.json"),&cfg)?}
    Ok(out)
}
pub fn expand(p:&str)->PathBuf{
    let home=env::var("USERPROFILE").or_else(|_|env::var("HOME")).unwrap_or_default();
    let path=if p=="~"||p.starts_with("~/")||p.starts_with("~\\"){home+&p[1..]}else{p.to_owned()};
    regex::Regex::new("%([^%]+)%").unwrap().replace_all(&path,|m:&regex::Captures|
        env::var(&m[1]).unwrap_or_else(|_|m[0].into())).into_owned().into()
}
