use super::*;
use crate::history::{reader,catalog};

fn term()->V{
    json!({"agent":"codex","sessionId":ID,"model":"gpt-5","effort":"low","startedAt":2000})
}
#[test]
fn bounded_preview_and_live_use_same_confirmed_source(){
    let dir=tempfile::tempdir().unwrap();
    let src=source("codex",dir.path());
    let write=|id:&str|{
        let meta=json!({"type":"session_meta","payload":{"id":id}});
        let user=json!({"type":"response_item","payload":{"type":"message","role":"user","content":"hello"}});
        std::fs::write(&src.path,format!("{meta}\n{user}\n{}\n",context())).unwrap();
    };
    write("foreign");
    assert!(reader::preview(&src).unwrap().model.is_none());
    write(ID);
    let h=reader::preview(&src).unwrap().model.unwrap();
    assert_eq!(h.at,Some(2400));
    catalog::remember(src);
    assert!(catalog::live_model(ID,"claude").is_none());
    let mut terms=[term()];
    live::update(&mut terms,catalog::live_model);
    assert_eq!(terms[0]["model"],"gpt-6.3");
    assert_eq!(terms[0]["effort"],"high");
    terms[0]=term();
    terms[0]["startedAt"]=json!(2401);
    live::update(&mut terms,catalog::live_model);
    assert_eq!(terms[0]["model"],"gpt-5");
}
#[test]
fn observed_screen_wins_and_markers_stay_private(){
    let mut t=term();
    t["modelObserved"]=json!(true);
    t["effortObserved"]=json!(true);
    t["model"]=json!("");
    let mut remote=t.clone();
    crate::relay::term(&mut remote,false);
    live::update(std::slice::from_mut(&mut t),|_,_|panic!());
    assert_eq!(t,remote);
    assert_eq!(t["model"],"");
    assert!(t.get("modelObserved").is_none()&&t.get("effortObserved").is_none());
    t["effortObserved"]=json!(true);
    live::update(std::slice::from_mut(&mut t),|_,_|sample("codex",&[context()]));
    assert_eq!(t["model"],"gpt-6.3");
    assert_eq!(t["effort"],"low");
    live::update(std::slice::from_mut(&mut t),|_,_|Some(Hint{model:"gpt-6".into(),at:Some(4000),effort:None}));
    assert!(t.get("effort").is_none());
}
#[test]
fn no_lookup_for_ambiguous_or_ineligible_terms(){
    live::update(&mut [term(),term()],|_,_|panic!());
    for (key,val) in [("remoteRun",json!(true)),("restoring",json!(true)),("exited",json!(0)),
        ("hibernation",json!(true)),("sessionId",json!("bad")),("startedAt",V::Null)]{
        let mut t=term();
        t[key]=val;
        live::update(&mut [t],|_,_|panic!());
    }
}
