use super::*;
use crate::store::accounts::{display_name,remote_id};

pub(super) fn rows_for(items:&[V],remote:bool,data:&V)->Vec<V>{
    items.iter().take(128).enumerate().map(|(index,r)|{
        let raw=text(&r["id"]);
        let id=if remote{remote_id("agy",raw)}else{raw.to_owned()};
        let label=if text(&r["name"]).is_empty(){text(&r["email"])}else{text(&r["name"])};
        let name=display_name(label,raw,"agy",index);
        let mut out=json!({"id":id,"name":name,"label":name,"active":r["active"]==true,
            "plan":crate::dashboard::relay::plan(text(&r["plan"])),"groups":quota::groups(r),"remote":remote});
        if quota::matches(data,r){
            let groups=quota::groups(data);
            if rows(&groups).len()>rows(&out["groups"]).len(){out["groups"]=groups}
        }
        if !remote{out["email"]=r["email"].clone()}
        out
    }).collect()
}

#[test]
fn agy_swap_relay_profiles(){
    let a="● [2] [A] Hana <one@example.test> (Active)\n↳ Status: [Google AI Pro] Private message";
    let b="○ [3] Two <two@example.test>\n↳ Status: [/private/file] Info";
    let rows=list::parse(&format!("{a}\nGemini Models\nWeekly: 55% remaining\n{b}")).unwrap();
    let remote=rows_for(&rows,true,&V::Null);
    assert_eq!(remote.len(),2);
    assert_eq!(remote[0]["id"],remote_id("agy","agyswap:one@example.test"));
    assert_eq!(remote[0]["name"],"Hana");
    assert_eq!(remote[0]["plan"],"Google AI Pro");
    assert_eq!(remote[0]["groups"][0]["weekly"],45.);
    assert_eq!(remote[0]["active"],true);
    assert_eq!(remote[1]["active"],false);
    assert_eq!(remote[1]["remote"],true);
    assert_ne!(remote[0]["id"],remote[1]["id"]);
    for bad in ["@", "example.test","Private message","/private/","\"slot\"","\"email\""]{
        assert!(!json!(remote).to_string().contains(bad))
    }
    assert_eq!(rows_for(&rows,false,&V::Null)[1]["id"],"agyswap:two@example.test");
}

#[test]
fn agy_swap_only_own_active_quota(){
    let accounts=list::parse("● [1] One <one@example.test>\n○ [2] Two <two@example.test>").unwrap();
    let mut quota=json!({"account":"ONE@example.test","groups":[{"name":"Gemini","weekly":37.}],
        "fetchedAt":chrono::Utc::now().to_rfc3339()});
    let current=rows_for(&accounts,true,&quota);
    assert_eq!(current[0]["groups"][0]["weekly"],37.);
    assert_eq!(current[1]["groups"],json!([]));
    quota["account"]=json!("two@example.test");
    assert!(rows_for(&accounts,true,&quota).iter().all(|r|r["groups"]==json!([])));
}
