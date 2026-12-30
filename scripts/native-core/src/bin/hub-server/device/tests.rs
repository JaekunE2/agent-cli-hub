use super::*;

#[test]
fn controls_require_current_dimensions_and_allowlisted_actions(){
    let command=|b|input::command(&b,Some((101,201)));
    assert_eq!(command(json!({"x":0.5,"y":1})).unwrap(),["input","tap","50","200"]);
    assert_eq!(command(json!({"x":0,"y":1,"x2":1,"y2":0.5})).unwrap(),
        ["input","swipe","0","200","100","100","300"]);
    assert!(input::command(&json!({"x":1,"y":1}),None).is_err());
    for bad in [json!({"x":1,"y":0,"width":201,"height":101}),json!({"x":1,"y":2}),
        json!({"x":1,"y":0,"x2":1}),json!({"key":"shell"}),json!({"url":"file:///temp"}),
        json!({"url":"http://user@example.org/"})]{assert!(command(bad).is_err())}
    assert_eq!(command(json!({"url":"https://example.org/a'b?a=1&b=2"})).unwrap().last().unwrap(),
        "'https://example.org/a'\\''b?a=1&b=2'");
    assert!(input::dimensions(&[0;24]).is_err());
}
#[test]
fn hud_profile_has_only_word_and_portrait(){
    let call=|b|control::apply(&b);
    call(json!({"target":"pc","action":"sync","word":"시그널","portrait":"YWJj","audio":"ignored"})).unwrap();
    assert_eq!(call(json!({"target":"pc","action":"profile"})).unwrap(),json!({"word":"시그널","portrait":"YWJj"}));
    for b in [json!({"target":"pc","action":"home"}),json!({"target":"pc","action":"play","id":"usb"}),
        json!({"target":"pc","action":"exec"}),json!({"target":"pc","action":"sync","word":"!!"}),
        json!({"target":"pc","action":"sync","word":"hello","portrait":"!"})]{assert!(call(b).is_err())}
}
#[tokio::test]
async fn relay_viewer_never_reaches_device(){
    for (path,method) in [("/api/test-device?screen=1","GET"),("/api/hud-control","POST")]{
        let m=json!({"path":path,"method":method,"role":"readonly"});
        assert_eq!(relay::handle(&m).await.unwrap_err(),403)
    }
    let m=json!({"path":"/api/hud-control","method":"POST","role":"full","headers":{"Content-Type":"text/plain"}});
    assert_eq!(relay::handle(&m).await.unwrap_err(),415)
}
