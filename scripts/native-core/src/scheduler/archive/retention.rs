use super::*;
use std::sync::LazyLock;
static ENTRY:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r"^([a-f0-9]{32})-([0-9]{13})-[a-f0-9]{64}\.[a-z0-9]{1,16}$").unwrap());
use file::directory;
pub fn prune(dir:&Path,now:i64,reserve:Option<u64>,purge:&str)->Option<()>{
    if !dir.try_exists().ok()?{return Some(())}
    if !directory(dir){return None}
    let mut files=vec![];
    let mut bytes=reserve.unwrap_or(0);
    let mut count=usize::from(reserve.is_some());
    for e in fs::read_dir(dir).ok()?{
        let e=e.ok()?;
        let name=e.file_name();
        let Some(c)=name.to_str().and_then(|s|ENTRY.captures(s))else{continue};
        let path=e.path();
        let Some(m)=path.symlink_metadata().ok()else{continue};
        if !file::plain(&m)||!m.is_file(){continue}
        files.push((c[2].parse::<i64>().ok()?,path,m.len(),&c[1]==purge));
        bytes=bytes.checked_add(m.len())?;
        count+=1;
    }
    files.sort();
    for (time,path,size,remove) in files{
        if !remove&&time>now.saturating_sub(LIFE)&&bytes<=128*1048576&&count<=500{continue}
        if !directory(dir){return None}
        let m=path.symlink_metadata().ok()?;
        if !m.is_file()||!file::plain(&m)||m.len()!=size{return None}
        fs::remove_file(path).ok()?;
        bytes-=size;
        count-=1;
    }
    Some(())
}
