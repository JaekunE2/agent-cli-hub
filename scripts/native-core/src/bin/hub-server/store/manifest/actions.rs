use super::*;

pub(super) fn normalize(list:&V,settings:&[V])->Result<Vec<V>,Fail>{
    let mut seen=std::collections::HashSet::new();
    let mut actions=vec![];
    for (i,a) in rows(list).iter().enumerate(){
        let generated=format!("action-{}",i+1);
        let id=val(&a["id"],&generated);
        if !a.is_object()||id.is_empty()||!seen.insert(id.to_owned()){
            return Err(bad("중복되거나 잘못된 액션 ID입니다."))
        }
        let kind=val(&a["kind"],"command");
        if !matches!(kind,"command"|"agent"|"pipeline"|"local"){
            return Err(bad("지원하지 않는 액션 kind입니다."))
        }
        let account=text(&a["accountSetting"]);
        if !account.is_empty()&&(matches!(kind,"agent"|"local")||
            !settings.iter().any(|s|s["type"]=="cli-account"&&s["key"]==account)){
            return Err(bad("잘못된 CLI 계정 설정입니다."))
        }
        let seconds=&a["timeoutSec"];
        let timeout=seconds.as_f64().or_else(||text(seconds).trim().parse().ok())
            .filter(|n|n.is_finite()&&*n>0.0).unwrap_or(180.0);
        let mut item=json!({
            "id":id,"label":val(&a["label"],id),"kind":kind,"cmd":text(&a["cmd"]).trim(),
            "prompt":text(&a["prompt"]).trim(),"params":rows(&a["params"]),
            "timeoutSec":timeout,"useGpuQueue":a["useGpuQueue"]==true
        });
        if kind=="local"{
            for (k,n) in [("serverId",128),("model",200)]{
                item[k]=json!(text(&a[k]).chars().take(n).collect::<String>())
            }
        }
        if !account.is_empty(){item["accountSetting"]=json!(account)}
        actions.push(item);
    }
    Ok(actions)
}
