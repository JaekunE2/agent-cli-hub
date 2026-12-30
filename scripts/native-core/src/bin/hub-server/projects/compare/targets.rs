use super::*;
use crate::local_llm::{network,registry};
mod select;
pub(super) use select::{choose,initial};
pub(super) fn catalog()->Checked<V>{
    let models=options::candidate_models();
    let mut list=vec![];
    let mut accounts=json!({"codex":[],"claude":[],"agy":[]});
    for row in crate::store::accounts::candidates()?{
        if s(&row["id"]).starts_with("agyswap:"){continue}
        if let Some(v)=accounts[s(&row["agent"])].as_array_mut(){v.push(pick(&row,"id label"))}
    }
    for (cli,label) in [("codex","Codex"),("claude","Claude Code"),("agy","Antigravity")]{
        list.push(json!({"id":cli,"label":label,"cli":cli,"accountId":"default"}))
    }
    for i in 0..3{
        let default=list[i].clone();
        let cli=s(&default["cli"]);
        for row in rows(&models[cli]["models"]){
            let model=s(&row["id"]);
            let label=format!("{} · {}",s(&default["label"]),s(&row["label"]));
            list.push(json!({"id":json!(["cli",cli,model]).to_string(),"label":label,
                "cli":cli,"accountId":"default","model":model}));
        }
    }
    let mut endpoints=json!({});
    for server in registry::servers().map_err(|_|unavailable())?{
        let id=s(&server["id"]);
        let Ok(url)=network::base(s(&server["url"]),true)else{continue};
        if id.is_empty()||!endpoints[id].is_null(){return Err(unavailable())}
        endpoints[id]=json!(digest(url.as_bytes()));
        for model in rows(&server["models"]).iter().filter_map(V::as_str).take(100){
            if model.is_empty()||model.len()>240||model.chars().any(char::is_control){continue}
            let label=format!("{} · {model}",s(&server["label"]));
            list.push(json!({"id":json!(["local",id,model]).to_string(),"label":label,
                "cli":"local","accountId":id,"model":model,"structured":true}));
        }
    }
    Ok(json!({"options":list,"accounts":accounts,"endpoints":endpoints}))
}
