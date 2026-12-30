use super::*;
pub(super) fn copy(file:&mut NamedTempFile,raw:&[u8],s:&Snapshot,id:&str,cwd:&str,first:bool)->Option<()>{
    if s.src.agent=="codex"&&!first{
        // Ordinary response and tool rows retain their exact serialization.
        let head=String::from_utf8_lossy(&raw[..raw.len().min(256)]);
        if !head.contains("session_meta")&&!head.contains("turn_context"){
            return file.write_all(raw).ok()
        }
    }
    let mut row=serde_json::from_slice::<V>(raw).ok()?;
    if s.src.agent=="codex"{
        if first{
            if row["type"]!="session_meta"{return None}
            let now=chrono::Utc::now().to_rfc3339();
            row["timestamp"]=now.clone().into();
            let p=&mut row["payload"];
            if p["id"]!=s.src.id&&p["session_id"]!=s.src.id||p["history_mode"]=="paginated"{return None}
            p["id"]=id.into();
            p["session_id"]=id.into();
            p["timestamp"]=now.into();
            p["cwd"]=cwd.into();
            p["forked_from_id"]=s.src.id.clone().into();
            p["history_mode"]="legacy".into();
            p.as_object_mut()?.remove("history_base");
        }else if row["type"]=="session_meta"{return None}
        else if row["type"]=="turn_context"&&row["payload"]["cwd"].is_string(){row["payload"]["cwd"]=cwd.into()}
    }else{
        if row["sessionId"].is_string()&&row["sessionId"]!=s.src.id{return None}
        if row["sessionId"].is_string()||matches!(text(&row["type"]),"user"|"assistant"|"system"|"attachment"|"queue-operation"){
            row["sessionId"]=id.into()
        }
        if row["cwd"].is_string()||first{row["cwd"]=cwd.into()}
    }
    writeln!(file,"{row}").ok()
}
