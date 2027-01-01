use super::*;
use axum::{extract::Query,http::HeaderMap,routing::get,Json,Router};

#[tokio::test]
async fn bound_screen_request_retains_only_model_and_effort(){
    let app=Router::new().route("/screen",get(|Query(q):Query<HashMap<String,String>>,headers:HeaderMap|async move{
        assert_eq!(headers.get("x-token").unwrap(),"synthetic");
        assert_eq!(q["id"],"1");
        assert_eq!(q["expectedConsolePid"],"8");
        assert_eq!(q["expectedStartedAt"],"4");
        assert_eq!(q["expectedSessionId"],row()["sessionId"].as_str().unwrap());
        assert_eq!(q["lines"],"8");
        assert_eq!(q["input"],"1");
        let mut v=row();
        v["ok"]=json!(true);
        v["lines"]=json!(["scrollback"]);
        v["inputLines"]=json!(["›","? for shortcuts · GPT-6.3-Astra persistent · 75% left"]);
        Json(v)
    }));
    let listener=tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port=listener.local_addr().unwrap().port();
    tokio::spawn(async move{axum::serve(listener,app).await.unwrap()});
    let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).build().unwrap();
    let target=Target::from_row(&row()).unwrap();
    let result=screen::read(&client,port,"synthetic",&target).await;
    assert_eq!(result,Some(json!({"model":"gpt-6.3-astra","effort":"persistent"})));
}

#[test]
fn legacy_screen_matches_workspace_above_notifications(){
    let mut body=row();
    let target=Target::from_row(&body).unwrap();
    body["ok"]=true.into();
    let path=std::env::temp_dir();
    body["inputLines"]=json!(["› Improve this project",format!("GPT-6.3-Astra high · {}",path.display()),
        "first notification","second · notification"]);
    let result=screen::extract(&body,&target).unwrap();
    assert_eq!(result,json!({"model":"gpt-6.3-astra","effort":"high"}));
    body["inputLines"]=json!(["› Ask Codex to do anything","────────",format!("GPT-6.3 Astra high fast · {}",path.display()),
        "← for agents · ? for shortcuts", "⚠ 2 warnings · f2 to view"]);
    assert_eq!(screen::extract(&body,&target),Some(result));
    body["inputLines"][0]="example in a previous turn".into();
    assert_eq!(screen::extract(&body,&target),Some(json!({})));
}

#[test]
fn subsequent_confirmation_does_not_reuse_previous_effort(){
    let mut t=row();
    let mut sample=Sample::default();
    sample.record(Some(json!({"model":"gpt-5.4","effort":"medium"})));
    sample.record(Some(json!({})));
    sample.apply(&mut t);
    assert_eq!(t["effort"],"medium");
    t=row();
    sample.record(Some(json!({"model":"gpt-5"})));
    sample.apply(&mut t);
    assert_eq!(t["effort"],"");
    assert_eq!(t["effortObserved"],true);
}
