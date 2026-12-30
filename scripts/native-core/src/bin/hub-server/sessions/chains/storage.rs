use super::*;
const FILE:&str="data/session-chains.json";
fn open()->Result<(disk::File,Vec<V>)>{
    let file=disk::File::open(FILE)?;
    let data=file.read()?.unwrap_or_else(||json!([]));
    let V::Array(rows)=data else{return Err(IO)};
    if rows.len()>50||rows.iter().any(|r|!r["id"].is_string()||!r["state"].is_string()){return Err(IO)}
    Ok((file,rows))
}
pub fn list_rows()->Result<Vec<V>>{Ok(open()?.1)}
pub fn update(f:impl FnOnce(&mut Vec<V>)->Result<V>)->Result<V>{
    static EDIT:Mutex<()>=Mutex::new(());
    let _guard=EDIT.lock().map_err(|_|IO)?;
    let (file,mut rows)=open()?;
    let result=f(&mut rows)?;
    file.save(&V::Array(rows))?;
    Ok(result)
}
pub fn create(row:V)->Result<V>{
    update(|items|{
        if items.len()==50{
            let i=items.iter().rposition(|r|matches!(text(&r["state"]),"cancelled"|"error"|"triggered"))
                .ok_or((Code::CONFLICT,"기존 체인을 정리한 후 추가하세요."))?;
            items.remove(i);
        }
        let view=public(&row);
        items.insert(0,row);
        Ok(json!({"ok":true,"chain":view}))
    })
}
pub fn cancel(id:&str,remove:bool)->Result<V>{
    update(|items|{
        let i=items.iter().position(|r|r["id"]==id).ok_or((Code::NOT_FOUND,"세션 체인이 없습니다."))?;
        if remove{items.remove(i);}
        else if items[i]["state"]=="waiting"{items[i]["state"]="cancelled".into();}
        Ok(json!({"ok":true}))
    })
}
pub fn public(r:&V)->V{
    let mut out=json!({});
    for key in ["id","sourceTermId","targetTermId","targetMode","targetAgent","targetCwd","promptTemplate",
        "includeLastReply","state","createdAt","triggeredAt","lastError","queueId","spawnedTermId"]{
        if let Some(v)=r.get(key){out[key]=v.clone()}
    }
    if r["state"]=="waiting"&&!r["proof"].is_object(){
        out["lastError"]="구버전 세션 소유권을 확인할 수 없습니다. 기존 연결을 취소하고 다시 등록하세요.".into()
    }
    out
}
