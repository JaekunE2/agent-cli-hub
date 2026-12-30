use super::*;
#[test]
fn reply_reopens_and_preserves_cancelled(){
    let mut db=json!({"items":[],"seq":4});
    let a=run(&mut db,"add",&json!({"by":"t:9","text":"first"})).unwrap();
    assert_eq!(a["id"],"P5");
    assert_eq!(a["watch"],json!(["t:9"]));
    let b=run(&mut db,"reply",&json!({"id":"p5","status":"done","text":"finished"})).unwrap();
    assert!(!due(&b));
    assert_eq!(view(&b)["messages"][0]["from"],"pickle");
    let task=run(&mut db,"say",&json!({"id":"5","text":"follow-up"})).unwrap();
    assert_eq!(task["status"],"open");
    assert!(due(&task));
    run(&mut db,"status",&json!({"id":"5","status":"dropped"})).unwrap();
    assert_eq!(run(&mut db,"reply",&json!({"id":"P5","text":"blocked"})).unwrap_err(),COLLISION);
    assert!(run(&mut db,"watch",&json!({"id":"P5","term":"9"})).is_err());
}
