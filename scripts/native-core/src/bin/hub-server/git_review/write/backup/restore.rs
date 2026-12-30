use super::*;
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
