use super::*;
const FILE:&str="app-runs.json";

pub(super) fn start(row:&V)->Result<(),Fail>{
    let id=text(&row["appId"]);
    disk::write(FILE,|db|{
        if db.get(id).is_none(){db[id]=json!([])}
        let list=db[id].as_array_mut().ok_or_else(unavailable)?;
        if list.iter().any(|r|r["status"]=="running"||r["runId"]==row["runId"]){return Err(conflict())}
        list.insert(0,row.clone());
        list.truncate(20);
        Ok(())
    })?;
    Ok(())
}
pub(super) fn save(t:&Task)->Result<(),Fail>{
    let id=text(&t.app["id"]);
    let mut row=t.row.clone();
    let account=text(&t.action["accountSetting"]);
    if !account.is_empty()&&!text(&t.app["env"][account]).is_empty(){
        row["stdout"]=json!("지정 계정으로 실행한 작업의 출력은 저장하지 않습니다.");
        row["stderr"]=json!("");
    }else{
        let log=runs::logs::Mask::new(&t.app,&t.hub.auth.token).public(&t.row);
        // Preserve only a fixed cause code after the scheduled failure logs are discarded.
        if let Some((kind,_,_))=crate::schedule::view::hint::CAUSES.iter().find(|(_,msg,_)|*msg==log["errorSummary"]){
            row["failureKind"]=json!(kind);
        }
        for k in ["stdout","stderr"]{row[k]=json!(text(&log[k]))}
    }
    disk::write(FILE,|db|{
        let list=db[id].as_array_mut().ok_or_else(unavailable)?;
        let mut same=list.iter_mut().filter(|v|v["runId"]==row["runId"]);
        let prior=same.next().ok_or_else(unavailable)?;
        if same.next().is_some()||prior["status"]!="running"||prior["appId"]!=id||prior["startedAt"]!=row["startedAt"]{
            return Err(fail(Code::CONFLICT,"실행 기록이 변경됐습니다."))
        }
        *prior=row;
        Ok(())
    })?;
    crate::relay::board::activity::monitor::app(&t.row);
    Ok(())
}
