use super::*;
fn validate(name:&str,s:&str)->Result<()>{
    if name.chars().count()>100||!name.chars().next().is_some_and(char::is_alphanumeric)||
        name.chars().any(|c|!c.is_alphanumeric()&&!" _.-".contains(c))||
        !crate::remote::jobs::transfer::name(name)||!allowed(Path::new(name))||
        s.trim().is_empty()||s.len()>LIMIT||s.contains('\0'){return Err(INVALID_FILE)}
    Ok(())
}
pub(super) fn make(t:&V,b:&V)->Result<V>{
    let name=text(&b["filename"]);
    let s=text(&b["content"]);
    validate(name,s)?;
    let hash=digest(&json!([binding(t),name,s]));
    let root=base()?.join("dot-outputs");
    let dir=root.join(hash);
    let p=dir.join(name);
    files::ensure(&root).map_err(|_|IO)?;
    files::ensure(&dir).map_err(|_|IO)?;
    if files::create(&p,s.as_bytes()).is_err()&&files::read(&p,LIMIT).map_err(|_|IO)?.as_deref()!=Some(s.as_bytes()){
        return Err(CHANGED)
    }
    let input=json!({"path":p,"title":name});
    if !Handle::current().block_on(artifacts::attach_dots(t,input)){return Err(IO)}
    Ok(json!({"filename":name}))
}
#[test]
fn allow_text_no_paths_or_devices(){
    assert!(validate("보고서.md","text").is_ok());
    for s in ["../other.txt",".env.txt","NUL.txt","script.js","name:foo.csv","/file.md"]{
        assert!(validate(s,"data").is_err())
    }
    assert!(validate("file.txt",&"a".repeat(LIMIT+1)).is_err())
}
