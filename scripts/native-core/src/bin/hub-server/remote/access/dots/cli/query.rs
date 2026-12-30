use super::*;
mod cache;
pub(in super::super) fn query(op:&str,b:&V)->Result<V>{
    if op=="query-all"{
        let mut results=profiles::accounts()?;
        for a in &mut results{
            let data=plain_command(a,"list");
            a["ok"]=data.is_ok().into();
            a["output"]=data.unwrap_or_else(|e|e.1.to_owned()).into();
        }
        return Ok(json!({"ok":true,"results":results}))
    }
    if op=="run"{
        let action=b["action"].as_str().unwrap_or("list");
        return Ok(json!({"ok":true,"action":action,"output":plain_command(b,action)?}))
    }
    if !matches!(op,"list"|"messages"|"insights"){return Err(INVALID)}
    let t=target(b)?;
    let n=b["limit"].as_u64().unwrap_or(20).clamp(1,32);
    let cache_key=format!("{}:{op}:{n}",t.key);
    cache::run(t.key.clone(),cache_key,op,b["force"]==true||b["fresh"]==true,||{
        let v=match op{
            "list"=>output::dots(&raw(&t,op,n)?)?,
            "messages"=>output::messages(&t,&raw(&t,op,n)?)?,
            _=>{
                let mut out=json!({"ok":true});
                for k in ["computers","automations","env","threads"]{
                    let v=match raw(&t,k,n){
                        Ok(data)=>json!({"ok":true,"data":data}),Err(e)=>json!({"ok":false,"error":e.1})
                    };
                    out[if k=="env"{"envStatus"}else{k}]=v;
                }
                out
            }
        };
        if t.key!=target(b)?.key{return Err(LOGIN)}
        Ok(v)
    })
}
fn plain_command(b:&V,k:&str)->Result<String>{
    let t=target(b)?;
    let mut c=command(&t)?;
    match k{
        "list"=>{c.arg("list");}
        "summary"=>{c.args(["summary","--no-activity"]);}
        "messages"=>{c.args(["messages","--limit","10"]);add_dot(&mut c,&t)}
        _=>return Err(INVALID)
    }
    invoke(c,None,30)
}
fn raw(t:&Target,k:&str,n:u64)->Result<V>{
    let mut c=command(t)?;
    c.args(["--json",k]);
    if k=="messages"{c.arg("--limit").arg(n.to_string());}
    if k!="list"{add_dot(&mut c,t)}
    let s=invoke(c,None,25)?;
    serde_json::from_str(&s).map_err(|_|OFFLINE)
}
pub(super) fn invalidate(){cache::clear()}
