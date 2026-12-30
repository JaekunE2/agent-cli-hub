use super::*;
fn fields(v:&V,keys:&[&str])->V{
    let mut out=json!({});
    for &k in keys{
        if let Some(x)=v.get(k).filter(|x|!x.is_object()&&!x.is_array()){out[k]=x.clone()}
    }
    out
}
pub fn usage(data:&V)->Option<V>{
    let mut accounts=vec![];
    for a in data["accounts"].as_array()?{
        if !a.is_object()||!a["id"].is_string(){return None}
        let mut card=fields(a,&["id","provider","label","plan","ok","live","email","error","fetchedAt","codexHasCredits"]);
        card["billing"]=if a["billing"].is_object(){fields(&a["billing"],&["label","at"])}else{V::Null};
        card["notes"]=V::Array(a["notes"].as_array().into_iter().flatten().filter(|n|n.is_string()).cloned().collect());
        card["meters"]=V::Array(a["meters"].as_array().into_iter().flatten().map(|m|
            fields(m,&["name","usedPercent","resetsAt","detail","headline"])).collect());
        accounts.push(card)
    }
    Some(json!({"available":true,"generatedAt":data["generatedAt"].as_str(),"accounts":accounts}))
}
pub fn account(a:&V)->V{
    let mut clean=fields(a,&["id","type","label","source","refresh","accountId","owner","monthlyCredits",
        "monthlyBudget","accountUuid","credentialsPath","tokenPath","authPath","configPath","keyPath"]);
    for key in ["token","apiKey","accessToken","sessionToken","adminKey"]{
        if a[key].as_str().is_some_and(|v|!v.is_empty()){clean[key]=json!("••••")}
    }
    clean
}
