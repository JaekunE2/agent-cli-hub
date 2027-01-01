use super::*;
use scope::Scope;
pub(super) fn locate<'a>(s:&'a V,q:&Scope)->Result<(String,&'a V)>{
    let rows=&s["sessionFolders"];
    let term=&rows[&q.term];
    let term=if !q.term.is_empty()&&term["termGeneration"]==q.generation{term}else{&V::Null};
    let alias=text(&term["alias"]);
    let k=if !q.native.is_empty(){&q.native}else if !alias.is_empty(){alias}else{&q.term};
    if q.ambiguous||!alias.is_empty()&&alias!=k{return Err("SESSION_AMBIGUOUS")}
    let native=if k==q.term{&V::Null}else{&rows[k]};
    if alias.is_empty()&&!term.is_null()&&!native.is_null(){return Err("SESSION_AMBIGUOUS")}
    let row=if alias.is_empty()&&!term.is_null(){term}else{native};
    Ok((k.to_owned(),row))
}
pub fn assign(s:&mut V,q:&Scope,key:&str,mut row:V){
    let rows=&mut s["sessionFolders"];
    if q.term==key{row["termGeneration"]=q.generation.clone()}
    else if !q.term.is_empty(){
        rows[&q.term]=json!({"termGeneration":q.generation,"alias":key})
    }
    rows[key]=row;
}
pub fn describe(s:&mut V,q:Scope,body:Option<V>)->Result<V>{
    let resolved=locate(s,&q);
    if let Some(b)=body{
        let (key,prev)=resolved?;
        if !q.editable{return Err("SESSION_READ_ONLY")}
        let zero=V::from(0);
        let n=store::next(&b,if prev.is_null(){&zero}else{&prev["revision"]})?;
        let row=binding::bind(&b,n)?;
        assign(s,&q,&key,row)
    }
    let row=locate(s,&q).map_or(&V::Null,|v|v.1);
    let mut root=row["primary"].clone();
    if row.is_null()&&!q.cwd.is_empty(){
        root=folder::inspect(&q.cwd).unwrap_or_else(||json!({"path":q.cwd}))
    }
    let refs=list(&row["refs"]);
    Ok(json!({"sessionKey":q.key,"revision":row["revision"].as_u64().unwrap_or(0),"managed":!row.is_null(),
        "editable":q.editable&&!q.ambiguous,"primaryCwd":root["path"],
        "referenceDirs":refs.iter().map(|b|&b["path"]).collect::<Vec<_>>(),
        "trustSummary":binding::trust(s,&root,refs),"applied":if row.is_null(){V::Null}else{q.applied}}))
}
pub fn summary(v:&V)->V{
    json!({"sessionKey":v["sessionKey"],"revision":v["revision"],"managed":v["managed"],
        "referenceCount":list(&v["referenceDirs"]).len(),"trustState":v["trustSummary"]["state"],
        "hasPendingChanges":v["managed"]==true&&v["applied"]["revision"]!=v["revision"]})
}
