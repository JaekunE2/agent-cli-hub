use super::*;
pub(in super::super) fn validate(o:&V,a:&V)->Result<V>{
    let op=text(&a["action"]);
    if a["risk"]!="none"||!matches!(op,"tap"|"swipe"|"key"|"text"|"wait"){return Err(DENY)}
    if op=="tap"&&a["i"].as_u64().is_none(){return Err(DENY)}
    if op!="wait"{guard::action(o,op,a)?;}
    let mut v=json!({"action":op});
    if op=="tap"{v["i"]=a["i"].clone()}
    if op=="key"{v["key"]=a["key"].clone()}
    if op=="swipe"{v["dir"]=a["dir"].clone()}
    Ok(v)
}
pub(super) fn log(run:&Run,n:u64,a:&V,input:u64,output:u64)->Result<()>{
    let action=match text(&a["action"]){
        s@("tap"|"swipe"|"key"|"text"|"wait"|"done"|"blocked")=>s,_=>"blocked"
    };
    let mut v=run.view.lock().map_err(|_|IO)?;
    v["step"]=n.into();
    v["model_calls"]=n.into();
    for (k,val) in [("in",input),("out",output)]{
        v["tokens"][k]=v["tokens"][k].as_u64().unwrap_or(0).saturating_add(val).into();
    }
    let entry=json!({"step":n,"at":iso(),"action":action,"blocked":a["risk"]!="none"});
    v["log"].as_array_mut().ok_or(IO)?.push(entry);
    Ok(())
}
