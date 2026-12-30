use super::*;
fn ui(name:&str)->V{
    json!({"elements":[{"i":1,"clickable":true,"bounds":[0,0,100,100],"text":name,"x":50,"y":50}]})
}
#[test]
fn uncertain_or_sensitive_actions_cannot_be_issued(){
    let point=json!({"i":1});
    assert_eq!(action(&ui("설정"),"tap",&point).unwrap(),json!({"x":50,"y":50}));
    for name in ["", "비밀번호 입력", "send", "송금", "결제 확인","주문하기","계정 삭제","로그아웃","결제하고 내역 보기"]{
        assert!(action(&ui(name),"tap",&point).is_err(),"{name}");
    }
    assert!(action(&ui("결제 내역 조회"),"tap",&point).is_ok());
    assert!(action(&ui("설정"),"tap",&json!({"x":150,"y":50})).is_err());
    assert!(action(&ui("설정"),"tap",&json!({"i":1,"label":"삭제"})).is_err());
    let mut o=ui("계속");
    o["elements"].as_array_mut().unwrap().push(json!({"text":"삭제하시겠습니까?"}));
    assert!(action(&o,"tap",&point).is_err());
    let field=json!({"editable":true,"focused":true,"type":"password"});
    assert!(screen(&json!({"elements":[field]})).is_err());
    assert!(action(&ui("일반"),"text",&json!({"text":"123456"})).is_err());
    assert!(action(&json!({"foreground":"com.kakao.talk","elements":[{"editable":true,"focused":true}]}),
        "key",&json!({"key":"enter"})).is_err());
}
