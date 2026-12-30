use super::*;
#[test]
fn asks_without_matching_quoted_examples(){
    let task=json!({"kind":"dev"});
    assert!(reason(&task,"작업 완료했습니다.\n> HUB_NEEDS_INPUT: 예시").is_empty());
    assert!(reason(&task,"승인이 필요하지 않습니다. 완료했습니다.").is_empty());
    assert!(reason(&task,"작업 완료했습니다. 진행할까요?").contains("답변"));
    assert!(reason(&task,"HUB_NEEDS_INPUT： 테스트 환경을 선택해 주세요.").contains("답변"));
    assert!(reason(&task,"시작하려면 승인을 부탁드립니다.").contains("승인"));
    assert!(reason(&task,"구현 계획\n1. 작업").contains("계획"));
    assert!(reason(&json!({"kind":"review"}),"구현 계획\n1. 작업").is_empty());
    assert!(reason(&task,"~~~\nHUB_NEEDS_INPUT: 예시\n~~~\nTests passed.").is_empty());
}
