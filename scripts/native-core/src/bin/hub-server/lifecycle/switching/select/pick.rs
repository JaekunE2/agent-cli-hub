use super::*;
pub(super) fn choose(b:&V,mut t:V,out:V)->Result<(V,V,V)>{
    let source=text(&out["sourceAgent"]);
    if !matches!(source,"codex"|"claude"|"agy")||t["agent"].is_string()&&t["agent"]!=source{return Err(stale())}
    t["agent"]=source.into();
    let id=b["account"].as_str().unwrap_or("auto");
    if id=="auto"&&out["stale"]==true{return Err(skip("사용량이 최신 상태가 아닙니다. 계정을 직접 선택하세요."))}
    let mut selected=out["candidates"].as_array().ok_or_else(stale)?.iter().filter(|v|{
        if v["selectable"]==false{return false}
        let requested=text(&b["requestedAgent"]);
        if !requested.is_empty()&&v["agent"]!=requested||b["sameAgentOnly"]==true&&v["agent"]!=source{return false}
        match id{
            "auto"=>v["best"]==true&&v["current"]!=true,
            "__cli__:claude"=>v["agent"]=="claude"&&v["default"]==true,
            _=>v.get("relayId").unwrap_or(&v["id"])==id
        }
    });
    let account=selected.next().ok_or_else(||skip("선택한 계정이 없거나 전환 가능한 계정이 없습니다."))?;
    if selected.next().is_some()||account["usable"]!=true||account["limited"]==true{
        return Err(skip("계정과 남은 사용량을 확인하세요."))
    }
    let prefs=&out["accountPrefs"]["byAccount"][text(&account["id"])];
    self::selected(b,t,account,prefs)
}
pub(super) fn selected(b:&V,t:V,account:&V,prefs:&V)->Result<(V,V,V)>{
    let mut spec=json!({"kind":account["agent"],"account":account["id"]});
    if let Some(value)=b.get("serviceTier"){
        if account["agent"]!="codex"||!matches!(value.as_str(),Some("fast"|"default")){return Err(stale())}
        spec["serviceTier"]=value.clone();
    }
    for k in ["model","effort"]{
        let value=b.get(k).unwrap_or(&prefs[k]);
        if !value.is_null()&&!value.is_string(){return Err(stale())}
        if let Some(s)=value.as_str(){spec[k]=s.into()}
    }
    Ok((t,account.clone(),spec))
}
