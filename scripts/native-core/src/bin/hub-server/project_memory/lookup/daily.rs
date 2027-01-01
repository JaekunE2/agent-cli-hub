use super::*;
mod record;
const OFF:&str="일일 요약을 켜고 다시 시도하세요.";
pub(in crate::project_memory) fn day(s:&Store,b:&V,token:&str)->Output{
    if !auto::available(s)||!text(&b["sessionId"]).is_empty()||!text(&b["group"]).is_empty(){return Err(INVALID.into())}
    let op=text(&b["op"]);
    let date=text(&b["date"]);
    let day=chrono::NaiveDate::parse_from_str(date,"%Y-%m-%d").map_err(|_|INVALID)?;
    if day.to_string()!=date||date.len()!=10{return Err(INVALID.into())}
    let Some(dir)=s.dir(op=="enable")?else{
        if op=="view"{return Ok(json!({"enabled":false,"items":[]}))}
        return Err(OFF.into())
    };
    let flag=dir.join(".daily-on");
    let active=files::read(&flag,0)?.is_some();
    let file=dir.join(format!(".daily-{date}.json"));
    let old=files::read(&file,65536)?;
    let mut status=json!({"enabled":active,"saved":old.is_some(),"items":[]});
    match op{
        "enable"|"disable"=>{
            if !active&&op=="enable"{files::create(&flag,b"")?}
            if active&&op=="disable"{fs::remove_file(flag).map_err(|_|BAD)?}
            status["enabled"]=json!(op=="enable");
        }
        "view"|"create"|"cancel"=>{}
        _=>return Err(INVALID.into())
    }
    if op=="cancel"{
        if old.is_some(){fs::remove_file(file).map_err(|_|BAD)?}
        status["saved"]=false.into();
        return Ok(status)
    }
    if status["enabled"]!=true{
        if op=="create"{return Err(OFF.into())}
        return Ok(status)
    }
    let saved=old.as_deref().map(|data|serde_json::from_slice::<V>(data).map_err(|_|BAD)).transpose()?;
    if op!="create"&&saved.is_none(){return Ok(status)}
    let src=Scope::new(s,b)?;
    let (ids,items)=record::collect(&src,day,token,(op!="create").then_some(saved.as_ref()).flatten())?;
    if op=="create"&&!ids.is_empty(){
        let bytes=serde_json::to_vec(&json!(ids)).map_err(|_|BAD)?;
        if bytes.len()>65536{return Err(BAD.into())}
        status["duplicate"]=json!(old.as_ref()==Some(&bytes));
        match old{
            Some(raw) if raw!=bytes=>files::edit(&file,&bytes,&raw)?,
            None=>files::create(&file,&bytes)?,
            _=>{}
        }
        status["saved"]=true.into();
    }
    status["items"]=V::Array(items);
    Ok(status)
}
