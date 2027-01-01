use super::*;
mod atomic;
const COLLISION:Failure=(StatusCode::CONFLICT,"백업에 없는 파일·폴더와 겹쳐 복원을 중단했습니다.");
fn inspect(d:&str,n:&str,new:bool)->Result<()>{
    if !valid_file(n)||!stats::allowed(n){return Err(DENIED)}
    let mut full=Path::new(d).to_path_buf();
    let mut path=n.split('/').peekable();
    while let Some(part)=path.next(){
        full.push(part);
        match full.symlink_metadata(){
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>break,
            Err(_)=>return Err(COLLISION),
            Ok(_)=>{
                let m=crate::history::files::plain(&full).ok_or(COLLISION)?;
                if path.peek().is_some(){if !m.is_dir(){return Err(COLLISION)}}
                else if new||!m.is_file(){return Err(COLLISION)}
            }
        }
    }
    Ok(())
}
pub(super) fn validate_single_file(raw:&str)->Result<&str>{
    let bytes=raw.as_bytes();
    let has_drive=bytes.len()>=2&&bytes[0].is_ascii_alphabetic()&&bytes[1]==b':';
    if raw.is_empty()||raw.starts_with('/')||raw.starts_with('\\')||has_drive||raw.chars().any(char::is_control)||!valid_file(raw)||!stats::allowed(raw){
        return Err(DENIED)
    }
    Ok(raw)
}
pub(super) fn one(idx:&Index,backup:&V,target:&str,file:&str)->Result<usize>{
    let clean=validate_single_file(file)?;
    let tree=text(&backup["treeSha"]);
    let diff=idx.run(&["diff","--raw","--no-abbrev","--no-ext-diff","--no-textconv","--no-renames","-z",tree,target,"--",clean])?;
    let mut fields=diff.split_terminator('\0');
    let Some(header)=fields.next()else{
        let entry=idx.run(&["ls-tree","-z",tree,"--",clean])?;
        if !entry.starts_with("100644 blob ")&&!entry.starts_with("100755 blob "){return Err(DENIED)}
        return Ok(0)
    };
    if fields.next()!=Some(clean)||fields.next().is_some(){return Err(DENIED)}
    let meta=header.split_whitespace().collect::<Vec<_>>();
    let valid=|mode:&str|matches!(mode.trim_start_matches(':'),"100644"|"100755"|"000000");
    if meta.len()!=5||!valid(meta[0])||!valid(meta[1])||!oid(meta[2])||!matches!(meta[4],"A"|"D"|"M"){return Err(DENIED)}
    atomic::apply(idx,target,clean,meta[2],meta[4])
}
pub(super) fn all(idx:&Index,backup:&V,target:&str)->Result<usize>{
    let tree=text(&backup["treeSha"]);
    let diff=idx.run(&["diff","--raw","--no-abbrev","--no-ext-diff","--no-textconv","--no-renames","-z",tree,target,"--"])?;
    let mut fields=diff.split_terminator('\0');
    let (mut paths,mut removed)=(vec![],0);
    while let Some(header)=fields.next(){
        let file=fields.next().ok_or(FAILED)?;
        let mut meta=header.split_whitespace();
        let valid=|mode:&str|matches!(mode.trim_start_matches(':'),"100644"|"100755"|"000000");
        if !meta.next().is_some_and(valid)||!meta.next().is_some_and(valid){return Err(DENIED)}
        let status=meta.next_back().ok_or(FAILED)?;
        if status=="D"{removed+=1}
        inspect(idx.dir,file,status=="A")?;
        paths.push(file);
    }
    capture::paths(idx,&["restore","--worktree",&format!("--source={target}"),"--"],&paths)?;
    Ok(removed)
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn validate_single_file_accepts_clean_relative_and_rejects_unsafe(){
        assert_eq!(validate_single_file("src/main.rs").unwrap(),"src/main.rs");
        assert_eq!(validate_single_file("README.md").unwrap(),"README.md");
        for bad in ["","../a.rs","a/../b.rs","/etc/passwd","C:/Windows/win.ini","C:\\a.rs",".git/config","sub/.git/HEAD",".env","a\\b.rs","./a.rs","dir/"]{
            assert!(validate_single_file(bad).is_err(),"expected reject for {bad}");
        }
    }
}
