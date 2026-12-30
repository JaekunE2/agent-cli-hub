use super::*;
pub(super) async fn ask(Json(b):Json<V>)->Json<V>{
    assert_eq!(b["options"]["num_gpu"],0);
    assert_eq!(b["model"],"mock");
    assert_eq!(b["format"]["additionalProperties"],false);
    assert!(!b.to_string().contains("synthetic-device-identity"));
    let action=json!({"risk":"none","action":"tap","i":1,"label":"설정"});
    Json(json!({"message":{"content":action.to_string()},"prompt_eval_count":13,"eval_count":5}))
}
pub(super) async fn run(h:&Hub){
    let body=json!({"goal":"설정 열기","dry_run":true});
    let res=local(h,"api/agent/run",Some(body)).await;
    assert_eq!(res.status(),Code::ACCEPTED);
    let v:V=serde_json::from_slice(&axum::body::to_bytes(res.into_body(),4096).await.unwrap()).unwrap();
    let path=format!("api/agent/status?id={}&wait=3",text(&v["id"]));
    let r=value(local(h,&path,None).await).await;
    assert_eq!(r["status"],"done");
    assert_eq!(r["proposed"]["i"],1);
    assert_eq!(r["model_calls"],1);
    assert_eq!(r["tokens"]["in"],13);
    assert_eq!(r["tokens"]["out"],5);
    let bad=json!({"goal":"인증번호 입력"});
    assert_eq!(local(h,"api/agent/run",Some(bad)).await.status(),Code::BAD_REQUEST);
    let external=json!({"goal":"설정 열기","backend":"codex"});
    assert_eq!(local(h,"api/agent/run",Some(external)).await.status(),Code::FORBIDDEN);
}
