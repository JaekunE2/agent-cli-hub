use super::*;
use regex::Regex;
use std::sync::LazyLock;

static PRIVATE:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)(^\.|(?:^|[-_. ])(?:secrets?|credentials?|tokens?|passwords?|private|auth|api[_-]?keys?|settings|accounts?|env|config|ssh|cookies?)(?:[-_. ]|$)|^(?:app|plugin|package|package-lock|manifest|apps|app-runs)\.json$)"
).unwrap());

fn folder(app:&V,rel:&str)->Option<PathBuf>{
    let src=registry::source(text(&app["cwd"]))?;
    let base=Path::new(src["path"].as_str()?);
    let child=registry::relative(rel)?;
    if child.components().any(|c|c.as_os_str().to_str().is_none_or(|s|s=="."||PRIVATE.is_match(s))){return None}
    let path=base.join(child);
    if !path.is_absolute()||path==base{return None}
    Some(path)
}
fn matches(name:&str,view:bool,re:&Regex)->bool{
    let ext=name.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    let ok=if view{matches!(ext.as_str(),"html"|"htm")}else{ext=="json"};
    ok&&filename(name).is_ok()&&!PRIVATE.is_match(name)&&re.is_match(name)
}

pub(super) fn collect(app:&V,view:bool)->Result<Vec<V>,Fail>{
    let out=&app["outputs"];
    let (dir,glob,default)=if view{("viewDir","viewGlob","*.html")}else{("dataDir","dataGlob","*.json")};
    let rel=text(&out[dir]);
    if rel.is_empty()||text(&app["cwd"]).is_empty(){return Ok(vec![])}
    let folder=folder(app,rel).ok_or_else(denied)?;
    if !safe::directory(&folder).map_err(|_|denied())?{return Ok(vec![])}
    let pat=text(&out[glob]).trim();
    if pat.len()>512{return Err(denied())}
    let body=regex::escape(if pat.is_empty(){default}else{pat}).replace(r"\*",".*").replace(r"\?",".");
    let re=Regex::new(&format!("(?i)^{body}$")).map_err(|_|denied())?;
    let mut files=vec![];
    for (i,item) in fs::read_dir(&folder).map_err(|_|unavailable())?.enumerate(){
        if i>=10000{return Err(fail(Code::PAYLOAD_TOO_LARGE,"산출물 파일이 너무 많습니다."))}
        let path=item.map_err(|_|unavailable())?.path();
        let Some(name)=path.file_name().and_then(|s|s.to_str()).filter(|s|matches(s,view,&re))else{continue};
        if let Some(row)=metadata(&path,name){files.push(row)}
    }
    files.sort_by(|a,b|b["mtimeMs"].as_f64().partial_cmp(&a["mtimeMs"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    Ok(files)
}

pub(super) fn metadata(path:&Path,name:&str)->Option<V>{
    let size=path.symlink_metadata().ok()?.len();
    let file=file::checked(path,size)?;
    let when=file.metadata().ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?;
    let ms=when.as_secs() as f64*1000.+when.subsec_nanos() as f64/1e6;
    let mtime=crate::schedule::iso(ms as i64).ok()?;
    Some(json!({"name":name,"path":path,"size":size,"mtimeMs":ms,"mtime":mtime}))
}
