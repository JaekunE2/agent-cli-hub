use super::*;
use index::Index;
mod catalog;
pub(in crate::git_review) mod last;
pub(in crate::git_review) mod capture;
mod save;
pub(in crate::git_review) mod turn;
mod restore;
mod file;
pub(in crate::git_review) fn list(d:&str)->Result<V>{Ok(json!(catalog::list(d)?))}
pub(super) fn run(h:&Hub,op:&str,q:&V,remote:bool,terms:&[V])->Result<V>{
    let _lock=lock()?;
    let s=scope::Scope::resolve(q,remote,terms)?;
    let dir=root(&directory(&s.cwd)?)?;
    let d=dir.as_str();
    guard::bound(&s,q,d,terms,true)?;
    let auto=op!="checkpoint";
    let single=op=="revert-file";
    let idx=Index::reserve(d)?;
    let check=||{
        let v=changes::snapshot(d,&s,None)?;
        guard::matches(&v,q)?;
        if single{file::validate(&v,q,d)?}
        else if auto&&(!q["review"]["all"].is_string()||q["review"]["all"]!=v["review"]["all"]){return Err(CHANGED)}
        Ok(v)
    };
    let v=check()?;
    let restore_file=if op=="checkpoint/restore"{
        match q.get("file"){
            None=>None,
            Some(val)=>{
                let path=val.as_str().ok_or(INVALID)?;
                let name=restore::validate_single_file(path)?;
                let full=Path::new(d).join(name);
                if !full.starts_with(&s.cwd)||!crate::code::snapshot_path(&full){return Err(DENIED)}
                Some(name)
            }
        }
    }else{None};
    let target=if op=="checkpoint/restore"{Some(catalog::tree(d,&q["checkpointId"])?)}else{None};
    guard::refresh(h,&s,d,q)?;
    let scratch=Index::scratch(d)?;
    let backup=save::record(&scratch,q,&v,auto)?;
    if !auto{return Ok(json!({"ok":true,"checkpoint":backup,"root":s.label(d)}))}
    guard::refresh(h,&s,d,q)?;
    check()?;
    let removed=if let Some(tree)=target{
        if let Some(file)=restore_file{
            restore::one(&scratch,&backup,&tree,file)?
        }else{
            restore::all(&scratch,&backup,&tree)?
        }
    }else{
        file::run(idx,&scratch,q,&backup)?;
        usize::from(q["untracked"]==true)
    };
    let mut out=json!({"ok":true,"root":s.label(d),"backup":backup,"removedCount":removed});
    if let Some(file)=restore_file{out["file"]=json!(file);}
    Ok(out)
}
