use super::*;
fn access(rotate:bool)->Result<String>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    file("login.json")?;
    let root=&root_path()?;
    let path=root.join("key.txt");
    let existing=crate::settings::check(&path,false).map_err(|_|IO)?;
    if existing&&!rotate{
        let s=fs::read_to_string(&path).map_err(|_|IO)?;
        let k=s.trim();
        if !(16..=128).contains(&k.len())||!k.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'-'|b'_')){
            return Err((Code::CONFLICT,"피클 연결 주소를 다시 발급하세요."))
        }
        return Ok(k.to_owned())
    }
    fs::create_dir_all(root).map_err(|_|IO)?;
    let mut salt=[0u8;18];
    getrandom::fill(&mut salt).map_err(|_|IO)?;
    let key=URL.encode(salt);
    let mut temp=tempfile::NamedTempFile::new_in(root).map_err(|_|IO)?;
    temp.write_all(key.as_bytes()).and_then(|_|temp.as_file().sync_all()).map_err(|_|IO)?;
    if existing{temp.persist(path).map_err(|_|IO)?;}else{temp.persist_noclobber(path).map_err(|_|IO)?;}
    Ok(key)
}
pub(in crate::remote::access::pickle) fn read()->Result<String>{access(false)}
pub(in crate::remote::access::pickle) fn rotate()->Result<String>{access(true)}
