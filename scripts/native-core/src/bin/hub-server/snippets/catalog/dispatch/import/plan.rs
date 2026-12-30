use super::*;
fn eligible(b:&V,all:bool,k:&str,n:&str)->bool{
    all||b[k].as_array().is_some_and(|items|items.iter().any(|v|v==n))
}
pub fn list(root:&Path,b:&V,all:bool,token:&str)->R<Vec<V>>{
    if !all{
        for key in ["skills","rules","mcps"]{
            if let Some(v)=b.get(key){
                if v.as_array().ok_or(BAD)?.iter().any(|v|!valid(v.as_str().unwrap_or_default())){return Err(BAD)}
            }
        }
    }
    let (_,meta)=object(root.join("manifest.json"))?;
    let (_,servers)=object(root.join("mcp/servers.json"))?;
    let mut skills=source::Skills::new(root,&meta,all)?;
    let mut plan=vec![];
    let mut seen=std::collections::HashSet::new();
    for cli in ["codex","claude","agy"]{
        if !all&&b["cli"]!=cli{continue}
        let profile=inspect::Profile::load(cli)?;
        for (name,cfg) in &profile.servers{
            if !eligible(b,all,"mcps",name)||!seen.insert(name.clone())||servers.get(name).is_some(){continue}
            let action=if source::safe_server(cfg,token){"copy"}else{"keep"};
            if !all&&action=="keep"{return Err(source::PROTECTED)}
            plan.push(json!({"cli":cli,"kind":"mcp","action":action,"name":name,"src":profile.mcp}));
        }
        if let Some(dir)=profile.rules{
            for name in names(&dir).unwrap_or_default(){
                if !eligible(b,all,"rules",&name)||name=="hub-vault-harness.md"||!rule(&name){continue}
                if !valid(&format!("{cli}-{name}"))||root.join("harness/rules").join(format!("{cli}-{name}")).exists(){continue}
                let src=dir.join(&name);
                if !crate::settings::check(&src,false).unwrap_or(false){continue}
                plan.push(json!({"cli":cli,"kind":"rule","action":"copy","name":name,"src":src}));
            }
        }
        for dir in profile.dirs{skills.add(&dir,cli,b,&mut plan)}
    }
    if all{skills.shared(b,&mut plan)}
    if !all&&plan.is_empty()&&b["importHarness"]!=true{return Err(STALE)}
    Ok(plan)
}
