use super::*;
#[test]
fn window_owner_binds_generation_and_parent(){
    let parent=json!({"id":"3","pid":43,"sessionId":"here","startedAt":27,"agent":"codex"});
    let child=json!({"id":"4","pid":44,"startedAt":32,"kind":"cmd","parentTermId":"3","parentStartedAt":27});
    let unrelated=json!({"id":"5","pid":45,"startedAt":32,"kind":"cmd","parentTermId":"3","parentStartedAt":22});
    let mut q=Params::from([("id".into(),"3".into()),("expectedStartedAt".into(),"27".into())]);
    let rows=[parent.clone(),child.clone(),unrelated];
    let found=scope::select(&q,&rows).unwrap();
    assert_eq!(found.children,vec![child]);
    assert_eq!(found.roots,vec![(43,27),(44,32)]);
    q.insert("expectedStartedAt".into(),"31".into());assert!(scope::select(&q,&rows).is_none());
    assert!(scope::select(&Params::new(),&rows).is_none());
    assert!(registry::lookup(43,Some(1),&rows).is_none());
    for name in ["ChatGPT","CODEx.exe","MCP","chrome.exe","ApplicationFrameHost WebView","openai"]{
        assert!(owned::protected(name));
    }
}
#[test]
fn window_preview_is_bounded_and_conditional(){
    let data=[255u8;32];
    let view=image::encode(&data,4,2,900,"").unwrap();
    assert_eq!(view.headers()["content-type"],"image/png");
    let tag=view.headers()["etag"].to_str().unwrap();
    assert_eq!(image::encode(&data,4,2,900,tag).unwrap().status(),Code::NOT_MODIFIED);
    assert_eq!(image::encode(&data,2,4,900,tag).unwrap().status(),Code::OK);
    assert!(image::encode(&data,2,2,900,"").is_none())
}
#[test]
fn session_query_filters_mismatched_parent_session_and_reused_generation(){
    let parent=json!({"id":"9","pid":90,"sessionId":"sess-a","startedAt":50,"agent":"codex"});
    let other_session_child=json!({"id":"10","pid":91,"startedAt":51,"windowParent":{"termId":"9","sessionId":"sess-b"},"parentStartedAt":50});
    let stale_gen_child=json!({"id":"11","pid":92,"startedAt":52,"windowParent":{"termId":"9","sessionId":"sess-a"},"parentStartedAt":40});
    let matched_child=json!({"id":"12","pid":93,"startedAt":53,"windowParent":{"termId":"9","sessionId":"sess-a"},"parentStartedAt":50});
    let q=Params::from([("sid".into(),"sess-a".into())]);
    let rows=[parent,other_session_child,stale_gen_child,matched_child.clone()];
    let found=scope::select(&q,&rows).unwrap();
    assert_eq!(found.owner,"9");
    assert_eq!(found.children,vec![matched_child]);
    assert_eq!(found.roots,vec![(90,50),(93,53)]);
}
#[test]
fn detached_session_gets_only_its_own_unbound_shell(){
    let shell=json!({"id":"8","pid":29,"startedAt":30,"windowParent":{"sessionId":"api","termId":""}});
    let other=json!({"id":"9","pid":30,"startedAt":31,"windowParent":{"sessionId":"api","termId":"old"}});
    let q=Params::from([("sid".into(),"api".into())]);
    let found=scope::select(&q,&[other,shell.clone()]).unwrap();
    assert_eq!(found.children,vec![shell]);
    assert_eq!(found.roots,vec![(29,30)]);
}
