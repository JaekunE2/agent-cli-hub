use super::*;

// Login discovery is display-only. Only the current CLI login can launch without a switch.
pub(super) fn add(rows:&mut Vec<V>,source:&str,t:&V,live:bool){
    for row in rows.iter_mut().filter(|r|r["agent"]=="agy"&&r["default"]!=true){
        row["geminiApi"]=true.into();
    }
    let cur=t["accountId"].as_str().unwrap_or(s(&t["account"]["id"]));
    let logins=crate::dashboard::google_logins(false);
    let single=logins.iter().filter(|v|v["active"]==true).count()==1;
    for login in logins{
        let active=single&&login["active"]==true;
        let id=s(&login["id"]);
        let current=live&&source=="agy"&&(cur==id||active&&matches!(cur,""|"default"|"agy-cli"|"__cli__:agy"));
        let slot=active.then(||rows.iter().position(|r|r["agent"]=="agy"&&r["default"]==true)).flatten();
        let mut row=slot.map(|i|rows.remove(i)).unwrap_or_else(||json!({
            "agent":"agy","id":if active{"__cli__:agy".to_owned()}else{accounts::remote_id("agy",id)},
            "default":active,"best":false,"usable":active,"limited":false,"sameAccount":false
        }));
        for k in ["name","label","plan"]{row[k]=login[k].clone()}
        row["current"]=current.into();
        row["active"]=active.into();
        row["standby"]=(!active).into();
        row["selectable"]=active.into();
        row["googleLogin"]=true.into();
        if current{row["best"]=false.into()}
        rows.push(row);
    }
    rows.sort_by_key(|r|(r["agent"]!=source,r["current"]!=true||r["sameAccount"]==true));
}
