use super::*;
mod filter;
pub(super) use filter::{code,skip};
fn bump(scope:&mut V,key:&str){scope[key]=json!(scope[key].as_u64().unwrap_or(0)+1)}
pub(super) fn list(dir:&Path,scope:&mut V,issues:&mut Vec<V>,token:&str)->Check<Vec<Item>>{
    let ignore=filter::ignore(dir,issues);
    let mut stack=vec![(dir.to_owned(),0)];
    let mut files=vec![];
    let mut left=LIMIT;
    let mut seen=0;
    'scan:while let Some((root,depth))=stack.pop(){
        if !files::directory(&root).unwrap_or(false){return Err(failed())}
        let Ok(entries)=fs::read_dir(&root)else{bump(scope,"readErrors");continue};
        for entry in entries.flatten(){
            seen+=1;
            if seen>25000||files.len()>=MAX||left==0{break 'scan}
            let path=entry.path();
            let Some(rel)=path.strip_prefix(dir).ok().and_then(Path::to_str)else{continue};
            let rel=rel.replace('\\',"/");
            let name=rel.rsplit('/').next().unwrap_or_default();
            let Some(meta)=crate::history::files::plain(&path)else{bump(scope,"excludedFiles");continue};
            let denied=rel.len()>1024||rel.chars().any(char::is_control)||skip(name)||ignore.is_match(&rel)||
                !crate::git_review::code_allowed(&rel)||clean(&rel,token)!=rel;
            if meta.is_dir(){
                if !denied&&depth<6{stack.push((path,depth+1))}else{bump(scope,"skippedDirs")}
                continue
            }
            if denied||!meta.is_file()||!code(&rel){bump(scope,"excludedFiles");continue}
            let size=meta.len();
            let Some(file)=crate::archive::file::checked(&path,size)else{bump(scope,"readErrors");continue};
            let mut buf=Vec::new();
            let n=size.min(left).min(FILE);
            if file.take(n).read_to_end(&mut buf).ok()!=Some(n as usize)||buf.contains(&0){bump(scope,"readErrors");continue}
            if n<size{bump(scope,"partialFiles")}
            left-=n;
            files.push((rel,String::from_utf8_lossy(&buf).into_owned(),size));
        }
    }
    scope["limitReached"]=json!(files.len()>=MAX||left==0||seen>25000);
    Ok(files)
}
