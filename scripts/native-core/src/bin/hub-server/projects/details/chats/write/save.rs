use super::*;
use crate::projects::{edit::transaction,store};
pub(super) fn commit(ctx:&(String,String),finishing:bool,request:&V,op:impl FnOnce(&V,&V,&mut V)->Checked<(String,Option<Run>)>)->Checked<(V,Option<Run>)>{
    let (pid,tid)=ctx;
    let _lock=crate::sessions::WRITE.write().map_err(|_|failed())?;
    let (file,mut data)=transaction::open().map_err(|_|failed())?;
    let hidden=links::hidden(&data["hidden"]).ok_or_else(failed)?;
    let p=rows(&data["projects"]).iter().find(|v|v["id"]==*pid).ok_or_else(missing)?;
    let t=rows(&p["tasks"]).iter().find(|v|v["id"]==*tid).ok_or_else(missing)?;
    let mut link=data["links"][pid].clone();
    if link.is_null(){link=json!({"ids":[]})}
    if !link.is_object()||["subChats","subChatReceipts"].iter().any(|k|
        !link[*k].is_null()&&(!link[*k].is_object()||*k=="subChatReceipts"&&
        !link[*k][tid].is_null()&&!link[*k][tid].is_object())){return Err(failed())}
    let visible=|c:&&V|!hidden.contains(text(&c["sessionId"]));
    let before=rows(&link["subChats"][tid]);
    let ack=&link["subChatReceipts"][tid][text(&request["requestId"])]["chatId"];
    if !finishing&&before.iter().any(|c|!visible(&c)&&(c["id"]==request["chatId"]||c["id"]==*ack)){
        return Err(missing())
    }
    let keys=before.iter().filter_map(|c|c["bodyRef"].as_str().map(String::from)).collect::<Vec<_>>();
    let (id,run)=op(p,t,&mut link)?;
    let payload=if run.is_some(){V::Null}else{
        let q=if finishing{Params::new()}else{Params::from([("projectId".into(),pid.clone())])};
        let mut v=load(rows(&link["subChats"][tid]).iter().filter(visible).collect(),&link,tid,&q,false,"").ok_or_else(failed)?;
        v.as_object_mut().ok_or_else(failed)?.remove("vaultRuns");
        v["chat"]=rows(&v["chats"]).iter().find(|c|c["id"]==id).cloned().unwrap_or_default();
        let err=rows(&v["chat"]["messages"]).last().map(|m|m["error"].clone()).unwrap_or_default();
        v["ok"]=json!(!finishing||err.is_null());
        if v["ok"]==false{v["error"]=err}
        v
    };
    if link!=data["links"][pid]{
        data["links"][pid]=link;
        file.save(&data).map_err(|_|failed())?;
        store::invalidate();
        for key in keys{body::pack::release(&key,&data)}
    }
    Ok((payload,run))
}
