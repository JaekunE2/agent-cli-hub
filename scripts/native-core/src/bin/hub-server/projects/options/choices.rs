use super::*;
use models::entry;
fn pairs(agent:&str,account:&str,fast:bool)->Vec<String>{
    let mut pairs=vec![];
    let mut push=|m:&str,e:&str|{
        if !entry::model(m)||e.is_empty()||entry::label(e).is_none()||pairs.len()>=256{return}
        let pair=format!("{m}@{e}");
        if !pairs.contains(&pair){pairs.push(pair)}
    };
    match agent{
        "claude"=>{
            for e in ["low","medium","high","xhigh","max"]{
                push("opus",e);
                if !matches!(e,"xhigh"|"max"){push("sonnet",e)}
            }
        }
        "codex"=>{
            let root=if matches!(account,""|"default"){None}
                else if let Some(dir)=crate::store::accounts::codex_home(account){Some(dir)}
                else{return vec![]};
            let cfg=config::for_home(root);
            for v in list(&cfg.cache["models"]){
                if v["visibility"]!="list"||v["supported_in_api"]==false||fast&&!models::supports_fast(v){continue}
                for level in list(&v["supported_reasoning_levels"]){
                    let effort=s(&level["effort"]);
                    if cfg.enabled.is_empty()||cfg.enabled.iter().any(|e|e==effort){push(s(&v["slug"]),effort)}
                }
            }
        }
        "agy"=>for v in list(&models::DEFAULTS["agy"]){
            let id=s(&v[0]);
            if let Some((_,level))=id.rsplit_once('-'){push(id,level)}
        },
        _=>{}
    }
    pairs
}
pub(in crate::projects) fn catalog(agent:&str,account:&str)->(Vec<String>,V){
    for_tier(agent,account,false)
}
pub(in crate::projects) fn for_tier(agent:&str,account:&str,fast:bool)->(Vec<String>,V){
    let mut available=pairs(agent,account,fast);
    let left=quota::constrain(agent,account,&mut available);
    (available,left)
}
