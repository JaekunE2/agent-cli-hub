use super::*;
use crate::library::files;
pub(super) mod path;
mod glob;
mod listing;
mod search;

pub fn run(roots: &[String],name: &str,b: &V) -> Result<V> {
    for root in roots {
        config::folder(&json!(root))?;
    }
    let selected=text(&b["cwd"]);
    let local;
    let roots=if matches!(selected,""|"."){roots}else{
        if let Some(root)=roots.iter().find(|dir|Path::new(dir)==Path::new(selected)){
            std::slice::from_ref(root)
        }else{
            let (dir,_)=path::resolve(roots,selected)?;
            if !files::directory(&dir).unwrap_or(false){
                if name=="search" && matches!(text(&b["directory"]),""|".") &&
                    crate::history::files::plain(&dir).is_some_and(|m|m.is_file()){
                    let mut args=b.clone();args["directory"]=json!(selected);
                    return search::run(roots,name,&args)
                }
                return Err(INVALID)
            }
            local=dir.to_str().ok_or(INVALID)?.to_owned();
            std::slice::from_ref(&local)
        }
    };
    if name=="close_file"{return Ok(json!({"openHandle":false}))}
    if matches!(name,"glob"|"find"|"search") {return search::run(roots,name,b)}
    if name == "read_files" {
        let count = b["max_lines"].as_u64().unwrap_or(80) as usize;
        let files = rows(&b["paths"]).iter().map(|p|read(roots,text(p),Some(1),count,1800)
            .unwrap_or_else(|_|json!({"path":text(p).chars().take(260).collect::<String>(),
                "error":"File is unavailable for workspace reading"}))).collect::<Vec<_>>();
        return Ok(json!({"files":files}))
    }
    let s = text(&b["path"]);
    if matches!(name,"list_dir"|"print_tree"|"open_folder"){
        let recursive=b["recursive"].as_bool().unwrap_or(name=="print_tree");
        let depth=if recursive{b["depth"].as_u64().unwrap_or(6).min(6)}else{0};
        return listing::run(roots,s,depth)
    }
    if name == "file_info" {
        let (file,rel) = path::resolve(roots,s)?;
        let Ok(m) = file.symlink_metadata() else {return Ok(json!({"path":rel,"exists":false}))};
        if !crate::settings::check(&file,m.is_dir()).map_err(|_| INVALID)? {return Err(INVALID)}
        let iso = chrono::DateTime::<chrono::Utc>::from(m.modified().map_err(|_| IO)?).to_rfc3339();
        return Ok(json!({"path":rel,"exists":true,"kind":if m.is_dir() {"directory"} else {"file"},
            "size":m.len(),"modifiedAt":iso}))
    }
    let head=b["head"].as_u64();
    let tail=b["tail"].as_u64();
    if head.is_some()&&tail.is_some() || (head.is_some()||tail.is_some())&&
        (b.get("start_line").is_some()||b.get("max_lines").is_some()){return Err(INVALID)}
    let start=tail.is_none().then(||num(&b["start_line"]).max(1) as usize);
    read(roots,s,start,head.or(tail).or_else(||b["max_lines"].as_u64()).unwrap_or(80) as usize,12000)
}

fn read(roots: &[String],s: &str,first: Option<usize>,count: usize,limit: usize) -> Result<V> {
    let (file,rel) = path::resolve(roots,s)?;
    let bytes = files::read(&file,1024*1024).map_err(|_| INVALID)?.ok_or(INVALID)?;
    if bytes.contains(&0) {return Err(INVALID)}
    let source = std::str::from_utf8(&bytes).map_err(|_| INVALID)?;
    let mut lines = source.lines().skip(first.map(|i|i-1).unwrap_or_else(||source.lines().count().saturating_sub(count)));
    let part = lines.by_ref().take(count).collect::<Vec<_>>().join("\n");
    let excerpt = part.chars().take(limit).collect::<String>();
    Ok(json!({"path":rel,"text":excerpt,"truncated":part.len()>excerpt.len()||lines.next().is_some()}))
}
