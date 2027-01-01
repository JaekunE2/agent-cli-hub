use super::*;

// Omitting a tier preserves the CLI's own default. "default" explicitly turns Fast off.
pub(super) fn set(out:&mut V,src:&V)->Option<()>{
    out.as_object_mut()?.remove("serviceTier");
    if let Some(tier)=src.get("serviceTier"){
        if out["agent"]!="codex"||!matches!(tier.as_str(),Some("fast"|"default")){return None}
        out["serviceTier"]=tier.clone();
    }
    Some(())
}

// An explicitly chosen model owns its tier. Never carry Fast over to a different model or CLI.
pub(in crate::projects) fn inherit(out:&mut V,sources:&[&V]){
    if out["agent"]!="codex"&&out["kind"]!="codex"{return}
    for src in sources{
        if !text(&src["agent"]).is_empty()&&src["agent"]!="codex"{continue}
        if let Some(tier)=src.get("serviceTier"){
            if text(&src["model"]).is_empty()||src["model"]==out["model"]{
                out["serviceTier"]=tier.clone();
            }
            return
        }
        if !text(&src["model"]).is_empty(){return}
    }
}

pub(in crate::projects) fn supported(v:&V)->bool{
    match v.get("serviceTier"){
        None=>true,
        Some(tier) if v["agent"]=="codex"||v["kind"]=="codex"=>
            tier=="default"||tier=="fast"&&options::fast_supported(text(&v["model"])),
        _=>false,
    }
}

#[test]
fn tier_is_explicit_and_bound_to_codex_model(){
    let mut target=json!({"agent":"codex","model":"a"});
    let src=json!({"agent":"codex","model":"a","serviceTier":"fast"});
    inherit(&mut target,&[&src]);
    assert_eq!(target["serviceTier"],"fast");
    set(&mut target,&json!({})).unwrap();
    inherit(&mut target,&[&json!({"model":"b"}),&src]);
    assert!(target.get("serviceTier").is_none());
    set(&mut target,&json!({"serviceTier":"default"})).unwrap();
    assert_eq!(target["serviceTier"],"default");
    for value in [json!(null),json!(1),json!("priority"),json!("fast\"")]{
        assert!(set(&mut target,&json!({"serviceTier":value})).is_none());
    }
    assert!(set(&mut json!({"agent":"claude"}),&src).is_none());
}
