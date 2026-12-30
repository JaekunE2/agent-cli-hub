use super::*;
use std::time::{Duration,Instant};
static BUSY:Mutex<()>=Mutex::new(());
pub(super) fn push(s:&V,b:&V,mut input:V)->Result<V>{
    let _lock=BUSY.try_lock().map_err(|_|(Code::CONFLICT,"다른 전송이 진행 중입니다."))?;
    let exclude=text(&b["exclude"]).split(',').map(str::trim).filter(|s|!s.is_empty()).collect::<Vec<_>>();
    let plan=json!({"sources":[{"path":b["path"]}],"exclude":exclude});
    let mut list=upload::collect(&plan)?;
    list.sort_by_key(|f|(f.2,std::cmp::Reverse(f.3)));
    let limit=|k:&str|b[k].as_f64().map(|n|(n*(1u64<<30)as f64)as u64).unwrap_or(LIMIT).min(LIMIT);
    let mut left=limit("max-gib");
    let rate=b["rate"].as_f64().unwrap_or(0.0);
    let (mut sent,mut pending)=(0u64,0u64);
    for chunk in list.chunks(48){
        let entries=|files:&[(PathBuf,String,u64,u64)]|json!(files.iter().map(|v|json!([v.1,v.2,v.3])).collect::<Vec<_>>());
        input["entries"]=entries(chunk);
        let status=rpc::call(s,protocol::COMPARE,&input,None)?;
        let mut batch=vec![];
        for i in rows(&status["needed"]){
            let f=chunk.get(i.as_u64().ok_or(REJECT)? as usize).ok_or(REJECT)?;
            pending+=1;
            if b["dry"]==true||f.2>left||f.2>limit("max-file-gib"){continue}
            left-=f.2;
            batch.push(f.clone())
        }
        if batch.is_empty(){continue}
        input["entries"]=entries(&batch);
        let file=upload::archive(&batch)?;
        let size=file.metadata().map_err(|_|IO)?.len();
        let at=Instant::now();
        let r=rpc::call(s,protocol::PUSH,&input,Some(file))?;
        let n=num(&r["sent"]);
        if n>batch.len()as u64{return Err(REJECT)}
        sent+=n;pending-=n;
        if rate>0.0{
            let wait=Duration::from_secs_f64((size as f64/(rate*1048576.)).min(120.0));
            std::thread::sleep(wait.saturating_sub(at.elapsed()));
        }
    }
    Ok(json!({"ok":true,"path":input["work"],"sent":sent,"pending":pending}))
}
