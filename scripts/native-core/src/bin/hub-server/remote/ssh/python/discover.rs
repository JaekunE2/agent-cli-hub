use super::*;
use std::sync::LazyLock;
static CACHE:LazyLock<Mutex<Option<(String,Instant,Option<PathBuf>)>>>=LazyLock::new(Default::default);
fn candidates(configured:&str)->Vec<PathBuf>{
    if !matches!(configured,""|"python"|"python3"){return vec![PathBuf::from(configured)]}
    let mut paths=Vec::new();
    #[cfg(windows)]
    if let Some(local)=env::var_os("LOCALAPPDATA"){
        let folder=PathBuf::from(local).join("Programs/Python");
        for f in std::fs::read_dir(folder).into_iter().flatten().flatten(){
            if f.file_name().to_string_lossy().starts_with("Python3"){paths.push(f.path().join("python.exe"))}
        }
        paths.sort();paths.reverse();
    }
    if let Some(path)=env::var_os("PATH"){
        for entry in env::split_paths(&path).filter(|p|p.is_absolute()){
            for exe in ["python","python3"]{paths.push(entry.join(format!("{exe}{}",env::consts::EXE_SUFFIX)))}
        }
    }
    #[cfg(windows)]
    if let Some(root)=env::var_os("SystemRoot"){paths.push(PathBuf::from(root).join("py.exe"))}
    paths
}
fn valid(p:&Path)->bool{
    p.is_absolute()&&!p.to_string_lossy().starts_with("\\\\")&&
        !p.components().any(|c|c.as_os_str().eq_ignore_ascii_case("WindowsApps"))&&
        crate::history::files::plain(p).is_some_and(|m|m.is_file())
}
pub(crate) fn debug()->V{
    let preferred=env::var("CCD_PYTHON").unwrap_or_default();
    let found=candidates(&preferred).into_iter().filter(|p|valid(p)).find(|p|
        p.to_str().is_some_and(|s|s.chars().all(|c|c.is_alphanumeric()||"_. :/\\()-".contains(c))));
    found.map_or_else(||json!("python"),|path|json!(path))
}
pub(super) fn python()->Result<PathBuf>{
    let cfg=servers::config()?;
    let preferred=env::var("CCD_PYTHON").unwrap_or_else(|_|text(&cfg["python"]).to_string());
    let error=(Code::SERVICE_UNAVAILABLE,"SSH 인증에 사용할 Python과 paramiko를 확인하세요.");
    let mut cache=CACHE.lock().map_err(|_|IO)?;
    if let Some((item,stamp,result))=cache.as_ref(){
        let ttl=if result.is_some(){300}else{15};
        if *item==preferred&&stamp.elapsed().as_secs()<ttl{return result.clone().ok_or(error)}
    }
    let resolved=candidates(&preferred).into_iter().filter(|p|valid(p)).take(8).find(|p|{
        let mut cmd=Command::new(p);
        cmd.args(["-I","-B","-c","from paramiko import SSHClient"]);
        run::capture(cmd,None,5).is_ok()
    });
    *cache=Some((preferred,Instant::now(),resolved.clone()));
    resolved.ok_or(error)
}
