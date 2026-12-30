use super::*;
mod focus;
mod rank;
mod source;
#[cfg(test)] mod tests;

fn workspace(cwd:&str)->Vec<String>{
    let mut paths=Vec::new();
    let mut dirs=std::collections::VecDeque::from([String::new()]);
    let mut n=0;
    let start=std::time::Instant::now();
    while let Some(rel)=dirs.pop_front(){
        if start.elapsed().as_millis()>240{break}
        let root=std::path::Path::new(cwd).join(&rel);
        let Ok(dir)=std::fs::read_dir(root)else{continue};
        for item in dir.flatten(){
            n+=1;
            if n>1200{return paths}
            let Ok(name)=item.file_name().into_string()else{continue};
            let full=if rel.is_empty(){name}else{format!("{rel}/{name}")};
            if !focus::safe(&full){continue}
            let Ok(m)=item.path().symlink_metadata()else{continue};
            if !crate::archive::file::plain(&m){continue}
            if m.is_dir()&&full.matches('/').count()<3{dirs.push_back(full.clone());}
            if rel.is_empty()||m.is_file()&&focus::source(&full){paths.push(full)}
        }
    }
    paths
}
pub(super) fn read(d:&build::Draft)->Result<Vec<String>>{
    let words=focus::keywords(&format!("{} {} {}",d.goal,text(&d.parent["title"]),text(&d.parent["detail"])));
    let head=if !d.commit.is_empty(){Some(d.commit.clone())}
        else if std::path::Path::new(&d.cwd).ancestors().any(|p|p.join(".git").exists()){
            git::head(&d.cwd)
        }else{None};
    if let Some(head)=head{
        if let Some(list)=source::ls(&d.cwd,&head){
            if !list.is_empty()||!d.commit.is_empty(){
                let found=source::hits(&d.cwd,&head,&words,&list).unwrap_or_default();
                return Ok(rank::names(list,&words,&found))
            }
        }else if !d.commit.is_empty(){return Err(stale())}
    }
    Ok(rank::names(workspace(&d.cwd),&words,&HashSet::new()))
}
