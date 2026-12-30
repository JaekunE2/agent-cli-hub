use super::*;
use std::io::{Read,Seek};
use sha2::{Digest,Sha256};
use crate::schedule::storage::digest;

fn changed()->Fail{fail(Code::CONFLICT,"ZIP 파일이 준비되지 않았거나 변경됐습니다.")}

impl Job{
    fn save(&self,mut tmp:NamedTempFile)->Result<u64,Fail>{
        if tmp.path().parent()!=Some(self.dir())||files::directory(self.dir())!=Ok(true){return Err(changed())}
        let f=tmp.as_file_mut();
        f.sync_all().and_then(|_|f.rewind()).map_err(|_|unavailable())?;
        let n=f.metadata().map_err(|_|unavailable())?.len();
        if n>MAX as u64{return Err(fail(Code::PAYLOAD_TOO_LARGE,"52 MiB를 초과하는 ZIP은 내보낼 수 없습니다."))}
        let mut sha=Sha256::new();
        let mut buf=[0u8;64*1024];
        let mut read=0;
        loop{
            let size=f.read(&mut buf).map_err(|_|unavailable())?;
            if size==0{break}
            read+=size as u64;
            if read>n{return Err(changed())}
            sha.update(&buf[..size]);
        }
        if read!=n{return Err(changed())}
        let hash=sha.finalize().iter().map(|b|format!("{b:02x}")).collect();
        tmp.persist_noclobber(&self.0.output).map_err(|_|fail(Code::CONFLICT,"ZIP을 저장할 수 없습니다. 같은 이름의 파일이나 권한을 확인하세요."))?;
        let _=self.0.digest.set(hash);
        Ok(n)
    }
    pub(in crate::store::export) fn finish(&self,result:Result<NamedTempFile,Fail>)->Result<(),Fail>{
        if self.0.saving.swap(true,Ordering::AcqRel){return Err(changed())}
        let result=result.and_then(|tmp|{
            self.update(json!({"stage":"save","stageLabel":"최종 위치에 저장 중…","percent":96}));
            self.save(tmp)
        });
        let mut v=self.0.view.lock().unwrap_or_else(|e|e.into_inner());
        match &result{
            Ok(n)=>{
                v["bytes"]=json!(n);
                v["stage"]=json!("done");
                v["stageLabel"]=json!("저장 완료");
                v["status"]=json!("ok");
                v["percent"]=json!(100);
            }
            Err((_,Json(err)))=>{
                v["status"]=json!("error");
                v["stage"]=json!("error");
                v["stageLabel"]=json!("내보내기 실패");
                v["error"]=err["error"].clone();
            }
        }
        v["finishedAt"]=json!(chrono::Utc::now().timestamp_millis());
        drop(v);
        self.expire_later();
        result.map(|_|())
    }

    pub(in crate::store::export) fn bytes(&self)->Result<Vec<u8>,Fail>{
        if self.expired()||self.view()["status"]!="ok"{return Err(changed())}
        let data=disk::read(&self.0.output,MAX).ok_or_else(changed)?;
        if self.0.digest.get()!=Some(&digest(&data)){return Err(changed())}
        Ok(data)
    }
}
