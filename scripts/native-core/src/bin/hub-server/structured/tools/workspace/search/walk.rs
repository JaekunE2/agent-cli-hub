use super::*;

pub fn visit(roots: &[String],scope: &str,mut take: impl FnMut(PathBuf,String,u64)->bool) -> Result<bool> {
    let (start,root) = if matches!(scope,""|".") {
        let start = PathBuf::from(&roots[0]);
        if !files::directory(&start).map_err(|_|INVALID)? {return Err(INVALID)}
        (start.clone(),start)
    } else {
        let (file,_) = path::resolve(roots,scope)?;
        let root = roots.iter().find(|r|file.starts_with(r.as_str())).ok_or(INVALID)?;
        (file,PathBuf::from(root.as_str()))
    };
    if plain(&start).is_none() {return Err(INVALID)}
    let mut todo = vec![start];
    let mut budget = 4000;
    let deadline = std::time::Instant::now()+Duration::from_secs(2);
    while let Some(file) = todo.pop() {
        if std::time::Instant::now()>=deadline {return Ok(true)}
        let Some(m) = plain(&file) else {continue};
        if m.is_file() && m.len()<=1024*1024 {
            let rel = file.strip_prefix(&root).map_err(|_|INVALID)?.to_string_lossy().replace('\\',"/");
            if take(file,rel,m.len()) {return Ok(true)}
        } else if m.is_dir() {
            let Ok(children) = std::fs::read_dir(&file) else {continue};
            for entry in children.flatten() {
                if budget==0 {return Ok(true)}
                budget -= 1;
                let p = entry.path();
                let Some(name) = p.file_name().and_then(|n|n.to_str()) else {continue};
                if path::allowed(name) {todo.push(p)}
            }
        }
    }
    Ok(false)
}
