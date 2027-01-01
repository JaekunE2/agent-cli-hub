use super::{Hub,Reply,rows,conflict,Json,StatusCode,json,Value};
use std::collections::HashMap;

// Filter before hashing so local rows cannot be reused by a relay client.
pub async fn relay_overview(h:Hub,q:HashMap<String,String>,full:bool)->Reply{
    let Ok((mut terms,stream))=h.host.display(&h.auth.token).await else{
        return (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"PTY unavailable"})))
    };
    h.host.observe_models(&h.auth.token,&mut terms);
    tokio::task::spawn_blocking(move||{
        crate::history::model::annotate(&mut terms);
        for row in &mut terms{
            crate::relay::term(row,full);
            if !full{if let Some(fields)=row.as_object_mut(){fields.remove("quickApprovalId");}}
        }
        let (terms,available)=crate::seen::decorate(terms);
        let attention=crate::attention::list(false);
        let mut body=json!({
            "pluginState":crate::plugins::relay::state(full),
            "features":{"localLlm":full&&crate::local_llm::available(),"hibernation":full&&h.host.lifecycle,"gitTargetReview":full,"agy":h.dashboard.agy,"projectRequests":full,"projectWiki":full,"projectWikiV2":full,"sessionIsolation":full&&h.host.launch,"launchReceipts":full&&h.host.launch,"streamReceipts":full&&stream,
                "deliveryReceipts":full&&h.host.chat,"deliveryLookup":full&&h.host.chat,"receiptPolling":full&&h.host.chat,
                "manualUnread":full&&available,"sharedReadReceipts":full&&available,"completionBatch":full&&available},
            "uiRevision":crate::web::revision(),"consoles":[],"live":[],"activeApiChats":[],
            "attentionAvailable":attention.is_some(),"attention":attention.unwrap_or_default(),"terms":[]
        });
        body["terms"]=Value::Array(terms);
        crate::sessions::decorate(&mut body,q.get("groups"),true);
        if let Some(base)=q.get("rows"){
            rows::pack(if full{"relay-overview-full"}else{"relay-overview"},&mut body,base);
        }
        (StatusCode::OK,Json(body))
    }).await.unwrap_or_else(|_|conflict())
}
