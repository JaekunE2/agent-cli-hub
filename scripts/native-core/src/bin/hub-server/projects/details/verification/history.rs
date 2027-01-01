use super::*;
use crate::sessions::{self,disk::File};
mod repair;
pub(super) const FILE:&str="data/verification-runs.json";
struct Records{file:File,data:Vec<V>,damaged:Option<Vec<u8>>}
fn open()->ResultRun<Records>{
    let file=File::open(FILE).map_err(|_|failed())?;
    let (data,damaged)=repair::read(&file)?;
    Ok(Records{file,data,damaged})
}
pub(super) fn previous(b:&V)->ResultRun<V>{
    let Some(id)=b.get("previousId")else{return Ok(V::Null)};
    if !id.is_string()||b.get("path").is_some()||b.get("behavior").is_some(){return Err(invalid())}
    let data=policy::load(FILE).ok_or_else(failed)?;
    rows(&data).iter().find(|r|r["id"]==*id&&r["kind"]=="behavior"&&r["task"]==b["task"]&&
        r["project"]==b["project"]&&r["candidateId"].is_null()&&r["sid"]==b["sid"]&&
        r["appId"]==b["appId"]&&(b["appId"].is_string()||r["scheduleRunId"]==b["scheduleRunId"])).cloned().ok_or_else(missing)
}
pub(super) fn record(run:V,previous:Option<&V>)->ResultRun<V>{
    let _guard=sessions::WRITE.write().map_err(|_|failed())?;
    let records=open()?;
    let data=&records.data;
    let same=|row:&V|["sid","at","stamp","kind","path","criteria"].iter().all(|k|row[k]==run[k]);
    let prior=if let Some(id)=previous{
        data.iter().find(|r|r["id"]==*id&&same(r)).ok_or_else(conflict)?.clone()
    }else{
        if let Some(row)=data.iter().find(|r|same(r)&&r["version"]==run["version"]&&
            r["generationRunId"]==run["generationRunId"]&&r["evidence"]==run["evidence"]){
            return Ok(row.clone())
        }
        V::Null
    };
    append(run,&prior,records)
}
pub(super) fn push(run:V,prior:&V)->ResultRun<V>{
    let _guard=sessions::WRITE.write().map_err(|_|failed())?;
    append(run,prior,open()?)
}
fn append(mut run:V,prior:&V,records:Records)->ResultRun<V>{
    let Records{file,mut data,damaged}=records;
    if !prior.is_null(){
        if !data.contains(prior)||prior["group"].as_str().is_none(){return Err(conflict())}
        if run["status"]=="fail"&&run["kind"]==prior["kind"]&&run["criteria"]==prior["criteria"]{
            use super::contract::FailureOrigin;
            let base=if prior["status"]=="running"{
                data.iter().find(|r|r["id"]==prior["previousId"]&&r["group"]==prior["group"]&&
                    r["path"]==run["path"]&&r["criteria"]==run["criteria"]&&r["version"]==run["version"]).unwrap_or(prior)
            }else{prior};
            match text(&base["status"]){
                "pass"=>run["failureOrigin"]=FailureOrigin::Introduced.as_str().into(),
                "fail"=>run["failureOrigin"]=FailureOrigin::PreExisting.as_str().into(),
                _=>{}
            }
        }
        run["previousId"]=prior["id"].clone();
        run["group"]=prior["group"].clone();
    }else{
        run["group"]=json!(crate::schedule_write::new_uuid().map_err(|_|failed())?)
    }
    run["id"]=json!(crate::schedule_write::new_uuid().map_err(|_|failed())?);
    run["createdAt"]=json!(crate::usage::millis());
    data.insert(0,run.clone());
    data.truncate(150);
    let mut bytes=0;
    for item in &mut data{
        bytes+=text(&item["thumbnail"]).len();
        if bytes>26*1024*1024{if let Some(o)=item.as_object_mut(){o.remove("thumbnail");}}
    }
    if let Some(raw)=damaged{repair::backup(&raw)?}
    file.save(&V::Array(data)).map_err(|_|failed())?;
    policy::invalidate(FILE);
    Ok(run)
}
