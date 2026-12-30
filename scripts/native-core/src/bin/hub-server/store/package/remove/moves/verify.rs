use super::*;

pub(super) fn file(path:&Path)->Result<(),Fail>{
    let meta=path.symlink_metadata().map_err(|_|conflict())?;
    file::checked(path,meta.len()).ok_or_else(conflict)?;
    Ok(())
}

pub(super) fn tree(path:&Path)->Result<(),Fail>{
    if !files::directory(path).map_err(|_|conflict())?{return Err(conflict())}
    let mut stack=vec![path.to_path_buf()];
    let mut count=0;
    while let Some(dir)=stack.pop(){
        if !crate::settings::check(&dir,true).map_err(|_|conflict())?{return Err(conflict())}
        for entry in fs::read_dir(&dir).map_err(|_|conflict())?{
            count+=1;
            if count>50_000{return Err(conflict())}
            let path=entry.map_err(|_|conflict())?.path();
            let meta=path.symlink_metadata().map_err(|_|conflict())?;
            if !file::plain(&meta){return Err(conflict())}
            if meta.is_dir(){stack.push(path)}else{file::checked(&path,meta.len()).ok_or_else(conflict)?;}
        }
    }
    Ok(())
}
