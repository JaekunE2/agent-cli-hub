use super::*;
#[test]
fn bounded_steps_and_no_unapproved_fallback(){
    let commands=plan::compile(&json!([{"launch":"org.example.test"},{"repeat":2,"steps":[{"tap":"설정"},{"wait":500}]}])).unwrap();
    assert_eq!(commands.len(),5);
    assert_eq!(commands[1]["args"]["text"],"설정");
    for x in [json!({"repeat":10000,"steps":[{"ui":true}]}),json!({"tap":{"i":2,"force":true}}),
        json!({"js":"test"}),json!({"op":"text","text":"otp 3456"}),json!({"tap":"ok","key":"back"})]{
        assert!(plan::compile(&json!([x])).is_err())
    }
}
