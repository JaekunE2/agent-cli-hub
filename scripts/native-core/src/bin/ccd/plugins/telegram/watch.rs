use super::*;
use sha2::{Digest,Sha256};
mod approve;

fn now()->String{chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true)}
fn digest(bytes:&[u8])->String{crate::hex(&Sha256::digest(bytes))}
fn valid(key:&str)->bool{!key.is_empty()&&key.len()<=96&&key.bytes().all(|v|v.is_ascii_alphanumeric()||matches!(v,b'-'|b'_'))}
fn files(root:&Path,dir:&str)->Result<Vec<PathBuf>>{
    let path=root.join(dir);
    if !path.exists(){return Ok(vec![])}
    store::directory(&path)?;
    Ok(std::fs::read_dir(path).map_err(|_|BAD)?.flatten().map(|e|e.path()).filter(|p|
        p.file_name().and_then(|n|n.to_str()?.strip_suffix(".json")).is_some_and(valid)
    ).take(512).collect())
}
fn persist(path:&Path,old:&[u8],value:&V)->Result<()>{
    let bytes=serde_json::to_vec(value).map_err(|_|BAD)?;
    store::save(path,Some(old),&bytes)
}

impl Bridge<'_>{
    pub(super) async fn watch(&mut self,owner:i64)->Result<()>{
        if self.cfg.approvals{
            for path in files(&self.root,"approvals")?{
                self.request(owner,&path).await?;
            }
        }
        if !self.cfg.notify{return Ok(())}
        for path in files(&self.root,"notify")?{
            let Ok((Some(bytes),mut v))=read(&path)else{continue};
            if !v["telegramSentAt"].is_null()||v["input"]==true{continue}
            let raw=v["text"].as_str().or_else(||v["html"].as_str()).unwrap_or("");
            if raw.is_empty(){continue}
            let strip=regex::Regex::new(r"<[^>]*>").map_err(|_|BAD)?;
            let line=strip.replace_all(raw,"");
            self.message(owner,&line,V::Null).await?;
            v["telegramSentAt"]=json!(now());
            persist(&path,&bytes,&v)?;
        }
        Ok(())
    }
}
