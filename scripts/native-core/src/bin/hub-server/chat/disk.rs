use super::*;
mod deferred;
mod retention;
#[cfg(test)] mod tests;
pub(crate) struct Ticket{
    path:PathBuf,prior:Vec<u8>,launch:bool,pub(crate) pending:bool
}
pub(crate) fn storage()->Reply{fail("RECEIPT_STORAGE","접수 기록을 저장할 수 없어 전송을 중단했습니다.")}
fn replay(row:&V,launch:bool)->Reply{
    let mut out=json!({"ok":true,"replayed":true});
    if launch{
        if row["recovered"]==true{out["recovered"]=true.into()}
        for k in ["id","startedAt","existing"]{out[k]=row[k].clone()}
        return (StatusCode::OK,Json(out))
    }
    for k in ["queued","immediate"]{
        if row[k].is_boolean(){out[k]=row[k].clone()}
    }
    for k in ["queueId","queueState","promptDigest"]{
        if let Some(s)=row[k].as_str().filter(|s|s.len()<=128&&s.bytes().all(|b|b.is_ascii_alphanumeric()||b"-_".contains(&b))){
            out[k]=json!(s)
        }
    }
    (StatusCode::OK,Json(out))
}
#[derive(Clone,Copy,PartialEq)]
pub(crate) enum Kind{Terminal,Console,Launch}
impl Kind{
    pub(super) fn prefix(self)->&'static str{if self==Self::Console{"console:"}else{""}}
}
pub(crate) fn begin(key:&str,hash:&str,compact:bool,send:bool,kind:Kind)->Result<Ticket,Reply>{
    let launch=kind==Kind::Launch;
    let data=std::env::current_dir().map_err(|_|storage())?.join("data");
    let dir=data.join(if launch{"terminal-launches"}else{"terminal-receipts"});
    if send{
        for d in [&data,&dir]{
            if files::ensure(d).is_err()&&!files::directory(d).unwrap_or(false){return Err(storage())}
        }
    }
    if !files::directory(&dir).map_err(|_|unknown())?{return Err(missing())}
    let path=dir.join(format!("{key}.json"));
    if let Some(bytes)=files::read(&path,8192).map_err(|_|unknown())?{
        let doc:V=serde_json::from_slice(&bytes).map_err(|_|unknown())?;
        let original=doc["hash"].as_str().ok_or_else(unknown)?;
        let matched=if compact{digest(format!("receipt-v1:{}{original}",kind.prefix()).as_bytes())==hash}else{original==hash};
        if !matched{return Err(fail("DELIVERY_CONFLICT","다른 전송에 사용한 식별자입니다."))}
        if doc["result"]["ok"]==true{return Err(replay(&doc["result"],launch))}
        if doc.get("result").is_some(){return Err(unknown())}
        if let Some(row)=deferred::lookup(&path,&bytes){return Err(replay(&row,launch))}
        if compact&&kind!=Kind::Terminal{return Err(unknown())}
        return Ok(Ticket{path,launch,prior:bytes,pending:true})
    }
    if !send{return Err(missing())}
    let prior=json!({"hash":hash}).to_string().into_bytes();
    files::create(&path,&prior).map_err(|_|unknown())?;
    retention::schedule(dir,launch);
    Ok(Ticket{path,launch,prior,pending:false})
}
fn missing()->Reply{fail("DELIVERY_MISSING","전송 기록이 없습니다.")}
impl Ticket{
    pub(crate) fn finish(self,row:&V){
        if row["ok"]==true{
            let (_,Json(mut result))=replay(row,self.launch);
            result.as_object_mut().unwrap().remove("replayed");
            deferred::finish(self,result);
        }else if row["delivery"]=="not-sent"&&files::read(&self.path,8192).ok().flatten()==Some(self.prior){
            let _=std::fs::remove_file(self.path);
        }
    }
}
