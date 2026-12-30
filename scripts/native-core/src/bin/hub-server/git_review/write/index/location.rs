use super::*;
pub(super) fn index(root:&str)->Result<PathBuf>{
    let path=Path::new(root).join(".git");
    let dir=if files::directory(&path).unwrap_or(false){path}else{
        let data=files::read(&path,4096).map_err(|_|DENIED)?.ok_or(DENIED)?;
        let link=std::str::from_utf8(&data).map_err(|_|INVALID)?.trim_end().strip_prefix("gitdir: ").ok_or(DENIED)?;
        let d=files::absolute(link).map_err(|_|DENIED)?;
        if !files::directory(&d).unwrap_or(false)||d.parent().and_then(Path::file_name)!=Some("worktrees".as_ref()){return Err(DENIED)}
        let back=files::read(&d.join("gitdir"),4096).map_err(|_|DENIED)?.ok_or(DENIED)?;
        if !session::same(Path::new(std::str::from_utf8(&back).map_err(|_|INVALID)?.trim_end()),&path){return Err(DENIED)}
        d
    };
    for item in ["MERGE_HEAD","CHERRY_PICK_HEAD","REVERT_HEAD","rebase-merge","rebase-apply","sequencer"]{
        if dir.join(item).try_exists().unwrap_or(true){return Err((StatusCode::CONFLICT,"기존 Git 작업을 마친 후 다시 시도하세요."))}
    }
    Ok(dir.join("index"))
}
