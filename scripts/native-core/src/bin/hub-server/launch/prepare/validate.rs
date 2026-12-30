use super::*;
pub(in crate::launch) fn check(b:&V,relay:bool)->Result<(),Reply>{
    for (k,v) in b.as_object().ok_or_else(invalid)?{
        if !match k.as_str(){
            "kind"|"cwd"|"resume"|"launchId"|"title"|"account"|"model"|"effort"=>
                v.is_string()&&!text(v).chars().any(char::is_control),
            "recoverFollowUp"=>v.is_string()&&text(v).len()<=380000&&!text(v).contains('\0'),
            "parentTermId"|"failedTermId"=>v.is_u64()||v.as_str().is_some_and(|s|!s.is_empty()&&s.len()<=128),
            "parentStartedAt"=>v.as_u64().is_some_and(|n|n>0)&&parent(b).is_some(),
            "debugPython"=>!relay&&b["kind"]=="cmd"&&v.is_boolean(),
            "serviceTier"=>b["kind"]=="codex"&&matches!(v.as_str(),Some("fast"|"default")),
            "windowParent"=>v.is_object(),
            "folders"=>v.is_object()&&!relay&&b["isolateWorktree"]!=true&&b["recoverMissingSource"]!=true,
            "isolateFrom"=>v.is_object()&&b["isolateWorktree"]==true,
            "rememberPreferences"|"skipPermissions"|"fork"|"recoverMissingSource"|"admin"|"isolateWorktree"=>v.is_boolean(),
            _=>false
        }{return Err(invalid())}
    }
    let agent=text(&b["kind"]);
    let resume=text(&b["resume"]);
    let cli=matches!(agent,"codex"|"claude"|"agy"|"cursor");
    if !(cli||matches!(agent,"cmd"|"powershell"|"pwsh"|"gitbash"|"ubuntu"))||
        !cli&&["resume","model","account","effort"].iter().any(|k|!text(&b[*k]).is_empty())||
        !resume.is_empty()&&(agent=="cursor"||!crate::schedule::input::uuid(resume))||
        (b["recoverMissingSource"]==true||!text(&b["recoverFollowUp"]).is_empty())&&
            (agent!="codex"||resume.is_empty()&&b.get("failedTermId").is_none())||
        b["fork"]==true&&(agent!="claude"||resume.is_empty())||
        b.get("failedTermId").is_some()&&!super::super::recovery::requested(b)||
        text(&b["title"]).len()>1024||text(&b["cwd"]).len()>8192||text(&b["account"]).len()>128{return Err(invalid())}
    let window=&b["windowParent"];
    if let Some(map)=window.as_object(){
        if map.is_empty()||window.get("sessionId").filter(|v|!v.is_null())
            .is_some_and(|v|!v.as_str().is_some_and(|s|s.len()<=128&&!s.chars().any(char::is_control))){
            return Err(invalid())
        }
        let sid=text(&window["sessionId"]);
        let api_shell=!cli&&(crate::structured::valid_id(sid)||crate::history::gemini::valid(sid));
        if parent(b).is_none()&&!crate::schedule::input::uuid(sid)&&!api_shell{return Err(invalid())}
        if let Some(id)=window.get("termId").filter(|v|!v.is_null()&&*v!=""){
            let key=if id.is_u64(){id.to_string()}else{text(id).to_owned()};
            if key.is_empty()||parent(b)!=Some(key){return Err(invalid())}
        }
    }
    if relay&&(!cli||b["isolateWorktree"]==true&&(!b["isolateFrom"].is_object()||!text(&b["cwd"]).is_empty())){
        return Err(forbidden())
    }
    Ok(())
}
#[test]
fn session_isolation_relay_needs_a_bound_source(){
    let mut b=json!({"kind":"codex","isolateWorktree":true,"cwd":"mock"});
    assert!(check(&b,true).is_err());
    b["isolateFrom"]=json!({"term":"42","startedAt":25});
    assert!(check(&b,true).is_err());
    b.as_object_mut().unwrap().remove("cwd");
    assert!(check(&b,true).is_ok());
}

#[test]
fn window_parent_rejects_invalid_and_keeps_compatible_inputs(){
    let uuid="00000000-0000-4000-8000-000000000000";
    assert!(check(&json!({"kind":"cmd","windowParent":{"termId":"42"}}),false).is_ok());
    assert!(check(&json!({"kind":"cmd","windowParent":{"termId":42}}),false).is_ok());
    assert!(check(&json!({"kind":"cmd","windowParent":{"sessionId":uuid}}),false).is_ok());
    for prefix in ["chat","gemini"]{
        let link=json!({"sessionId":format!("{prefix}-{uuid}")});
        assert!(check(&json!({"kind":"cmd","windowParent":link}),false).is_ok());
        assert!(check(&json!({"kind":"codex","windowParent":link}),false).is_err());
    }
    assert!(check(&json!({"kind":"cmd","parentTermId":"42","parentStartedAt":100}),false).is_ok());
    assert!(check(&json!({"kind":"cmd","parentTermId":"42","windowParent":{"termId":"42","sessionId":uuid}}),false).is_ok());

    assert!(check(&json!({"kind":"cmd","windowParent":{}}),false).is_err());
    assert!(check(&json!({"kind":"cmd","parentTermId":"42","windowParent":{}}),false).is_err());
    assert!(check(&json!({"kind":"cmd","parentTermId":"42","windowParent":{"sessionId":"a".repeat(129)}}),false).is_err());
    assert!(check(&json!({"kind":"cmd","parentTermId":"42","windowParent":{"sessionId":"bad\nid"}}),false).is_err());
    assert!(check(&json!({"kind":"cmd","parentTermId":"42","windowParent":{"termId":"43"}}),false).is_err());
}

#[test]
fn system_shells_are_local_only_and_reject_cli_fields(){
    for kind in ["gitbash","ubuntu"]{
        assert!(check(&json!({"kind":kind}),false).is_ok());
        assert!(check(&json!({"kind":kind}),true).is_err());
        assert!(check(&json!({"kind":kind,"resume":"00000000-0000-4000-8000-000000000000"}),false).is_err());
        assert!(check(&json!({"kind":kind,"model":"gpt-5"}),false).is_err());
    }
}
