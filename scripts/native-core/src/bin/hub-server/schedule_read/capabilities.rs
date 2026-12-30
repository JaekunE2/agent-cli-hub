use super::*;
use crate::store;

const SPEC:[(&str,&str,&str);3]=[
    ("codex","Codex","context"),("claude","Claude","add-dir"),("agy","Antigravity","context")
];

pub(crate) fn installed(id:&str)->bool{
    SPEC.iter().any(|s|s.0==id)&&store::link::resolve(id,json!([])).is_ok()
}

pub(super) fn remote()->Vec<V>{
    SPEC.into_iter().map(|(id,label,mode)|json!({
        "id":id,"label":label,"referenceMode":mode,"available":installed(id)
    })).collect()
}

pub(super) fn local(launch:bool)->V{
    let mut cli=remote();
    let choices=store::accounts::schedule_choices();
    for row in &mut cli{
        let id=row["id"].as_str().unwrap_or_default();
        let accounts=choices(id);
        let mut ids=vec![json!("default")];
        for account in &accounts{
            if !ids.contains(&account["id"]){ids.push(account["id"].clone())}
        }
        row["accounts"]=V::Array(accounts);
        row["accountIds"]=V::Array(ids);
        row["fallbackAccounts"]=false.into();
        if row["available"]==false{row["reason"]="RUNNER_UNAVAILABLE".into()}
        else if !launch{
            row["available"]=false.into();
            row["reason"]="LIVE_SESSION_REQUIRED".into();
        }
    }
    json!({"cli":cli,"activateOnSave":true,"liveSessionsOnly":!launch,
        "apps":store::action::scheduled::catalog()})
}
