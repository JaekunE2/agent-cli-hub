use crate::{plain,Error};
use std::{fs,io,path::{Path,PathBuf}};
mod stage;
pub(crate) mod file;

const NAMES:[&str;6]=["config.json","projects.json","session-groups.json","favorites.json","ui-prefs.json","schedules.json"];
type Pending=Vec<(&'static str,Vec<u8>)>;

pub(super) fn run(source:&Path,target:&Path,pending:Option<Pending>,local:bool)->Result<(),Error>{
    let _guard=file::lock(target)?;
    crate::unused(target)?;
    let dir=target.join(".import-pending");
    let data=target.join("data");
    if plain(&data)?.is_some_and(|m|!m.is_dir()){return Err(Error::Invalid)}
    let destination=|name:&str|match name{
        "projects.json"|"ui-prefs.json"|"schedules.json"=>data.join(name),_=>target.join(name)
    };
    let fresh=pending.is_some();
    if let Some(files)=pending{
        // Another installer could have completed while the source was being converted.
        for name in NAMES{
            if plain(&destination(name))?.is_some(){return Err(Error::Used)}
        }
        stage::prepare(source,&dir,files,local)?;
    }
    let files=stage::read(source,&dir,local)?;
    let mut links=vec![];
    for name in NAMES{
        let src=dir.join(name);
        let dst=destination(name);
        let present=plain(&dst)?.is_some();
        let Some(hash)=files[name].as_str()else{
            if present||plain(&src)?.is_some(){return Err(Error::Used)}
            continue
        };
        if !file::matches(&src,hash)?{return Err(Error::Used)}
        if present{
            if fresh||!file::matches(&dst,hash)?{return Err(Error::Used)}
        }else{links.push((src,dst,hash))}
    }
    let done=stage::destination(target)?;
    let mut written=0;
    let result=(||{
        for (src,dst,_) in &links{
            if dst.parent()==Some(data.as_path()){
                if plain(&data)?.is_none(){fs::create_dir(&data)?}
                if !plain(&data)?.is_some_and(|m|m.is_dir()){return Err(Error::Invalid)}
            }
            fs::hard_link(src,dst).map_err(|e|match e.kind(){
                io::ErrorKind::AlreadyExists=>Error::Used,_=>Error::Invalid
            })?;
            written+=1;
        }
        fs::rename(&dir,&done)?;
        Ok(())
    })();
    if let Err(error)=result{
        for (src,dst,hash) in &links[..written]{
            if plain(&data).is_ok()&&file::same(src,dst)&&file::matches(dst,hash).unwrap_or(false){
                let _=fs::remove_file(dst);
            }
        }
        return Err(error)
    }
    for name in files.as_object().ok_or(Error::Invalid)?.keys(){
        fs::remove_file(done.join(name))?;
    }
    fs::remove_file(done.join("manifest"))?;
    fs::remove_dir(done)?;
    Ok(())
}
