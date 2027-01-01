use super::*;

fn checked(path:&Path)->bool{
    path.file_name().is_some_and(|n|n==if cfg!(windows){"agy-swap.exe"}else{"agy-swap"})&&
        path.parent().is_some_and(|p|files::directory(p).unwrap_or(false))&&
        crate::history::files::plain(path).is_some_and(|m|m.is_file())
}
pub(super) fn find()->Option<PathBuf>{
    #[derive(serde::Deserialize,Default)]
    struct Config{#[serde(rename="agySwap")]exe:Option<String>}
    let file=files::read(Path::new("config.json"),1024*1024).ok()?;
    let config:Config=match file{
        Some(data)=>serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&data)).ok()?,
        None=>Config::default()
    };
    let custom=config.exe.as_deref().unwrap_or_default();
    if !custom.is_empty(){
        let file=files::absolute(custom).ok()?;
        return checked(&file).then_some(file)
    }
    let home=env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).map(PathBuf::from)?;
    let name=format!("agy-swap{}",env::consts::EXE_SUFFIX);
    for path in ["AppData/Local/Programs/agy-swap",".local/bin"]{
        let bin=home.join(path).join(&name);
        if checked(&bin){return Some(bin)}
    }
    let spec=crate::store::link::resolve("agy-swap",json!([])).ok()?;
    let path=files::absolute(text(&spec["cmd"])).ok()?;
    if path.parent()?==env::current_dir().ok()?{return None}
    checked(&path).then_some(path)
}
fn query(bin:&Path,cmd:&str)->Option<Vec<V>>{
    let data=probe::capture(bin,json!([cmd]),None)?;
    list::parse(std::str::from_utf8(&data).ok()?)
}
pub(super) fn run(bin:&Path,force:bool,target:Option<&str>)->Option<Vec<V>>{
    if !checked(bin){return None}
    if let Some(id)=target{
        let before=query(bin,"list")?;
        let selected=before.iter().find(|r|r["email"]==id)?;
        if selected["active"]==true{return Some(before)}
        if !checked(bin){return None}
        probe::capture(bin,json!(["--switch-to",id]),None)?;
        let after=query(bin,"list")?;
        return after.iter().any(|r|r["email"]==id&&r["active"]==true).then_some(after)
    }
    let mut accounts=query(bin,"list")?;
    if force&&!accounts.is_empty(){
        let limits=query(bin,"limits").unwrap_or_default();
        list::apply_limits(&mut accounts,&limits);
    }
    Some(accounts)
}
