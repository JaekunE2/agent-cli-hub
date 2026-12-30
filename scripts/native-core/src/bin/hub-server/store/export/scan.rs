use super::*;
use crate::{archive::file,library::files};
use std::fs;
mod root;
mod rules;

fn denied()->Fail{bad("앱 전용 폴더와 파일 접근 권한을 확인하세요.")}
fn limit()->Fail{bad("내보내기 용량 또는 항목 수 한도를 초과했습니다.")}

pub(super) fn collect(app:&V,include:bool)->Result<(Vec<(PathBuf,String,u64)>,usize),Fail>{
    if text(&app["cwd"]).is_empty(){return Ok((vec![],0))}
    let base=root::checked(app)?;
    let excluded=rules::outputs(app,include)?;
    let mut dirs=vec![PathBuf::new()];
    let mut entries=vec![];
    let (mut total,mut skipped,mut visited)=(0u64,0,0);
    while let Some(rel)=dirs.pop(){
        if excluded.contains(&rel.to_string_lossy().replace('\\',"/").to_lowercase()){continue}
        let dir=base.join(&rel);
        if !files::directory(&dir).unwrap_or(false){return Err(denied())}
        for item in fs::read_dir(dir).map_err(|_|denied())?{
            visited+=1;
            if visited>20000{return Err(limit())}
            let item=item.map_err(|_|denied())?;
            let Ok(name)=item.file_name().into_string()else{continue};
            if !rules::allowed(&name){continue}
            let path=item.path();
            let meta=path.symlink_metadata().map_err(|_|denied())?;
            if !file::plain(&meta){continue}
            let child=rel.join(&name);
            if meta.is_dir(){
                if child.components().count()<=8&&rules::directory(&name,include){dirs.push(child)}
                continue
            }
            if !meta.is_file()||file::checked(&path,meta.len()).is_none(){continue}
            if meta.len()>50*1024*1024{skipped+=1;continue}
            total+=meta.len();
            if total>200*1024*1024||entries.len()>=3998{return Err(limit())}
            entries.push((path,child.to_string_lossy().replace('\\',"/"),meta.len()));
        }
    }
    entries.sort_unstable_by(|a,b|a.1.cmp(&b.1));
    Ok((entries,skipped))
}
