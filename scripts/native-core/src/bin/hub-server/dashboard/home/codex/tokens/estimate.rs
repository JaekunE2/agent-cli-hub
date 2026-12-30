use super::*;
mod quota;
mod tracker;
// Existing Hub estimate coefficients. These are not invoice amounts.
fn rates(model:&str)->Option<[f64;3]>{
    Some(match model{
        "gpt-6.2-sol"|"gpt-6.1-sol"=>[2.,0.1,10.],
        "gpt-6.1-terra"=>[1.,0.05,5.],
        "gpt-6.2-astra"=>[8.,0.4,40.],
        "gpt-6-astra"=>[10.,1.,50.],
        _=>return None
    })
}
pub(crate) fn request_cost(model:&str,input:u64,cached:u64,output:u64)->Option<f64>{
    if [input,cached,output].iter().any(|n|*n>MAX){return None}
    let [a,b,c]=rates(model)?;
    Some((a*input as f64+b*cached as f64+c*output as f64)/1e6)
}
fn price(row:&Event)->([f64;3],bool){
    let rate=rates(&row.model);
    let unknown=rate.is_none();
    let [a,b,c]=rate.unwrap_or([2.,0.1,10.]);
    let [input,cached,_,output,_]=row.tokens;
    ([a*(input-cached) as f64/1e6,b*cached as f64/1e6,c*output as f64/1e6],unknown)
}
static LOCK:Mutex<()>=Mutex::new(());
pub(super) fn all<'a>(mut groups:Map<String,Vec<&'a Event>>,snapshots:&'a Map<String,Event>)->Result<V>{
    let _lock=LOCK.lock().map_err(|_|IO)?;
    let plans=read("data/codex-subscription-profiles.json")?;
    let file=File::open("data/codex-cli-tokens-native.subscription.json").map_err(|_|IO)?;
    let prior=file.read().map_err(|_|IO)?;
    let old=if let Some(v)=prior{v}else{read("data/codex-cli-tokens.json.subscription.json")?};
    let mut quotas=old.clone();
    if quotas.get("quotas").is_none(){quotas["quotas"]=json!({})}
    if !quotas["quotas"].is_object(){return Err(IO)}
    for (a,s) in snapshots{groups.entry(a.clone()).or_default().push(s)}
    let mut items=vec![];
    for (a,mut events) in groups{
        events.sort_by_key(|r|r.at);
        let tracker=&mut quotas["quotas"][&a];
        items.push(quota::estimate(&a,&events,&plans,tracker));
        if tracker.is_null(){quotas["quotas"].as_object_mut().ok_or(IO)?.remove(&a);}
    }
    if old!=quotas&&!items.is_empty(){file.save(&quotas).map_err(|_|IO)?}
    Ok(V::Array(items))
}
fn read(name:&str)->Result<V>{
    let v=File::open(name).and_then(|f|f.read()).map_err(|_|IO)?.unwrap_or_else(||json!({}));
    if v.is_object(){Ok(v)}else{Err(IO)}
}
