use super::*;
fn tokens(turn:&str,n:u64)->V{
    json!({"timestamp":"2026-12-01T07:00:05Z","type":"event_msg","payload":{"type":"token_count",
        "turn_id":turn,"info":{"total_token_usage":{"input_tokens":n,"cached_input_tokens":n/2,
        "output_tokens":n,"total_tokens":n*2}}}})
}
#[test]
fn only_charge_the_matching_round(){
    let (mut c,mut g)=(Counters::default(),Goal::default());
    let ctx=json!({"type":"turn_context","timestamp":"2026-12-01T07:00:01Z","payload":{"turn_id":"t","model":"gpt-6.2-sol"}});
    c.observe("codex",&json!({"type":"session_meta","payload":{"source":"cli"}}),&mut g);
    c.observe("codex",&ctx,&mut g);g.observe(&ctx,None);
    c.observe("codex",&tokens("t",100),&mut g);
    let ask=json!({"type":"response_item","timestamp":"2026-12-01T07:00:04Z","payload":{"type":"message","role":"user"}});
    g.observe(&ask,Some("work [Hub SMART aaaaaaaaaaaaaaaaaaaaaaaa]"));
    c.observe("codex",&tokens("t",110),&mut g);
    let mut item=tokens("t",120);
    item["payload"]["rate_limits"]=json!("x".repeat(1025));
    for _ in 0..2{c.line(&serde_json::to_vec(&item).unwrap(),&mut g)}
    c.observe("codex",&tokens("other",180),&mut g);
    let row=g.view("test").unwrap();
    assert_eq!(row["usage"]["tokens"],40);
    assert!((row["usage"]["usd"].as_f64().unwrap()-0.000221).abs()<1e-10);
    g.observe(&ask,Some("steering [Hub SMART bbbbbbbbbbbbbbbbbbbbbbbb]"));
    c.observe("codex",&tokens("t",200),&mut g);
    assert!(g.view("test").unwrap()["usage"].is_null());
}
#[test]
fn incremental_repeat_does_not_double_charge(){
    let (mut c,mut g)=(Counters::default(),Goal::default());
    g.transcript("claude",&V::Null,"user","check [Hub SMART aaaaaaaaaaaaaaaaaaaaaaaa]",&json!(1));
    for n in [1,3,3]{
        c.observe("claude",&json!({"type":"assistant","message":{"id":"a","usage":{"input_tokens":n}}}),&mut g)
    }
    assert_eq!(g.view("test").unwrap()["usage"]["tokens"],3);
}
