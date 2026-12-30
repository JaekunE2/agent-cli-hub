use super::*;
use sha2::{Digest,Sha256};
use std::io::Read;
fn digest(dir:&Path,file:&Path,len:u64)->Result<Vec<u8>>{
    let path=dir.join(file);
    if !files::directory(path.parent().ok_or_else(io)?).map_err(|_|io())?{return Err(io())}
    let mut f=crate::archive::file::checked(&path,len).ok_or_else(io)?.take(len);
    let mut hash=Sha256::new();
    let mut buf=[0;65536];
    while f.limit()>0{
        let n=f.read(&mut buf).map_err(|_|io())?;
        if n==0{return Err(stale())}
        hash.update(&buf[..n]);
    }
    Ok(hash.finalize().to_vec())
}
fn compare(p:&V,id:&str)->Result<(usize,Vec<V>)>{
    let root=root()?;
    let dir=|phase:&str|run_folder(&root,p,&json!({"id":id,"phase":phase})).map(|v|PathBuf::from(v.0));
    let (a,b)=(dir("start")?,dir("finish")?);
    let (before,after)=(copy::scan(&a)?,copy::scan(&b)?);
    let mut changes=vec![];
    for f in before.keys().chain(after.keys().filter(|f|!before.contains_key(*f))){
        let x=before.get(f).filter(|m|!m.0);
        let y=after.get(f).filter(|m|!m.0);
        let status=match (x,y){
            (None,Some(_))=>"A",(Some(_),None)=>"D",
            (Some(l),Some(r)) if l.1!=r.1||digest(&a,f,l.1)?!=digest(&b,f,r.1)?=>"M",
            _=>continue
        };
        changes.push((f.to_str().ok_or_else(io)?.replace('\\',"/"),status))
    }
    changes.sort_unstable_by(|a,b|a.0.encode_utf16().cmp(b.0.encode_utf16()));
    Ok((changes.len(),changes.into_iter().take(100).map(|(path,status)|json!({"path":path,"status":status})).collect()))
}
pub(in crate::projects) fn attach(p:&V,t:&V,id:&str,row:&mut V)->bool{
    if id.is_empty()||!rows(&p["fileRuns"]).iter().any(|r|r["id"]==id&&r["taskId"]==t["id"]&&
        r["finishedAt"].as_u64().is_some_and(|ts|ts>0)){return false}
    match compare(p,id){
        Ok((n,list))=>{
            row["source"]=json!("snapshot");
            row["snapshotId"]=json!(id);
            row["files"]=V::Array(list);
            row["total"]=json!(n)
        }
        Err(_)=>row["fileError"]=json!("이 작업의 시작·완료 파일을 비교할 수 없습니다.")
    }
    true
}
