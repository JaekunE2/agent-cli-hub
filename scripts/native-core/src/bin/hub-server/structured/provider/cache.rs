use super::*;

// Keep only a short, conversation-specific fingerprint. Never copy a previous report into the next one.
fn tag(scope:&str,value:&str)->String{
    let mut hash=omh_guard::CachePrefixGuard::prefix_hash(scope,value);
    hash.truncate(16);
    hash
}

pub(super) fn first(doc:&V,system:&str,tools:&str)->V{
    let scope=tag(text(&doc["id"]),text(&doc["serverId"]));
    let prefix=json!({"scope":scope,"system":tag(&scope,system),"tools":tag(&scope,tools)});
    let previous=rows(&doc["messages"]).iter().rev().nth(1)
        .filter(|m|m["role"]=="assistant" && m["model"]==doc["account"])
        .map(|m|&m["providerReport"]["cache"]["prefix"])
        .filter(|p|p["scope"]==scope && ["system","tools"].iter().all(|key|{
            let s=text(&p[*key]);
            s.len()==16 && s.bytes().all(|b|b.is_ascii_hexdigit())
        }));
    let turn=match previous{
        None=>"baseline",
        Some(prev)=>match (prev["system"]!=prefix["system"],prev["tools"]!=prefix["tools"]){
            (false,false)=>"unchanged",
            (true,false)=>"system",
            (false,true)=>"tools",
            (true,true)=>"both",
        }
    };
    json!({"turn":turn,"prefix":prefix,"changes":usize::from(matches!(turn,"system"|"tools"|"both"))})
}

#[test]
fn only_compare_consecutive_turns_for_this_conversation_server_and_model(){
    let mut doc=json!({"id":"private-chat","serverId":"private-server","account":"private-model",
        "messages":[{"role":"assistant","model":"private-model"},{"role":"user","text":"private-user"}]});
    let initial=first(&doc,"private-system","private-tools");
    assert_eq!(initial["turn"],"baseline");
    assert!(!initial.to_string().contains("private"));
    doc["messages"][0]["providerReport"]["cache"]=initial;
    for (system,tools,turn) in [
        ("private-system","private-tools","unchanged"),("changed","private-tools","system"),
        ("private-system","","tools"),("changed","","both")
    ]{
        assert_eq!(first(&doc,system,tools)["turn"],turn);
    }
    for field in ["id","serverId","account"]{
        let mut other=doc.clone();
        other[field]=json!("switched");
        assert_eq!(first(&other,"changed","")["turn"],"baseline");
    }
    doc["messages"][0]["providerReport"]=json!({});
    assert_eq!(first(&doc,"changed","")["turn"],"baseline");
}
