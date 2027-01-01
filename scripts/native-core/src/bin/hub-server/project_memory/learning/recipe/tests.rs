use super::*;

#[test]
fn completion_requires_evidence_and_excludes_failures(){
    for answer in [
        "화면 수정 후 빌드 통과 여부를 확인하세요.",
        "화면을 수정했습니다. 빌드는 통과했지만 테스트 실패.",
        "빌드 검증 완료 후 회귀 검증 불가",
        "Updated the layout. Tests have not passed.",
        "Build completed. Regression tests are pending.",
        "Unverified fix for a build error.",
    ]{
        assert!(Recipe::session("화면 레이아웃",answer).is_none());
    }
    let good=Recipe::session("UI layout","Reproduced, fixed, tests passed.").unwrap();
    assert_eq!(good.topic,"ui");
    assert_eq!(good.ops,["repro","edit","test","verify"]);
}

#[test]
fn neither_free_text_nor_unknown_steps_become_instructions(){
    let mut good=Recipe::session("사내 화면 private-name","private-name 요소를 수정했습니다. 회귀 테스트 통과").unwrap();
    let content=good.render("sample",false).unwrap();
    assert!(!content.contains("private-name"));
    good.ops.push("private-name".into());
    assert!(good.render("sample",false).is_none());
    assert!(Recipe::browser(vec!["edit".into()]).render("sample",true).is_none());
}

#[test]
fn only_interactive_sessions_learn(){
    let allow=crate::project_memory::recall::binding::interactive;
    assert!(allow(&json!({"remoteRun":false})));
    for k in ["operator","remoteRun","appId","projectTask","projectMerge","research","appSession"]{
        assert!(!allow(&json!({(k):true})));
    }
    assert!(!allow(&json!({"remoteRun":{"hostId":"example"}})));
}
