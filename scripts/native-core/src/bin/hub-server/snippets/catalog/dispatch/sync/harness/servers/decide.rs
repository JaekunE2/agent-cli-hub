use super::*;

pub(super) fn changes(root:&Path,cli:&str,token:&str,all:&V,owners:&V,p:&inspect::Profile,
                     verified:&mut HashMap<String,bool>,rows:&mut Vec<V>)->R<Vec<Edit>>{
    let mut edits=vec![];
    let mut keys=std::collections::BTreeSet::new();
    for obj in [all,owners]{
        for name in obj.as_object().ok_or(IO)?.keys(){
            if !valid(name)||keys.len()>128{return Err(BAD)}
            keys.insert(name);
        }
    }
    for n in keys{
        let cfg=&all[n];
        let previous=owners[n].as_str().map(str::to_owned);
        let actual=p.servers.get(n);
        let active=cfg.is_object()&&cfg["enabled"]!=false&&targets(cfg,false).as_array()
            .is_some_and(|ids|ids.iter().any(|id|id==cli))&&(cfg["cliOnly"]!=true||cfg["source"]==cli);
        let mut config=None;
        let action=if !active{
            if previous.is_none(){continue}
            "remove"
        }else if actual.is_some_and(|v|v["enabled"]!=false&&mcp::endpoint(v)==mcp::endpoint(cfg)){
            continue
        }else if actual.is_some()!=previous.is_some()||p.servers.keys().any(|k|k!=n&&k.to_lowercase()==n.to_lowercase()){
            "conflict"
        }else if !*verified.entry(n.clone()).or_insert_with(||mcp::probe::recent(root,n,cfg)){
            "check"
        }else{
            config=Some(format::fields(cli,cfg)?);
            if previous.is_some(){"replace"}else{"add"}
        };
        if action=="remove"||config.is_some(){
            edits.push(Edit{name:n.to_owned(),previous,config});
        }
        let label=crate::redaction::clean(n,token);
        rows.push(json!({"name":label,"action":action,"transport":
            if action=="remove"{""}else if s(cfg,"url").is_empty(){"stdio"}else{"http"}}))
    }
    Ok(edits)
}
