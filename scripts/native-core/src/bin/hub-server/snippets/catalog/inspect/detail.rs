use super::*;
pub fn one(root:&Path,cli:&str,token:&str)->R<V>{
    let p=Profile::load(cli)?;
    let mut data=p.summary(cli);
    let (_,m)=object(root.join("manifest.json"))?;
    let (_,servers)=object(root.join("mcp/servers.json"))?;
    let clip=|t:&str,n:usize|crate::redaction::clean(t,token).chars().take(n).collect::<String>();
    let mut skills=std::collections::BTreeMap::new();
    for dir in &p.dirs{
        for n in names(dir).unwrap_or_default(){
            if skills.contains_key(&n){continue}
            let src=dir.join(&n);
            let dest=root.join("skills").join(&n);
            let linked=slot(&src,&dest)=="linked";
            let path=if linked{&dest}else{&src};
            if !files::directory(path).unwrap_or(false){continue}
            let body=text(&path.join("SKILL.md")).ok().flatten();
            let t=body.as_deref().unwrap_or_default();
            let info=frontmatter::parse(t);
            let own=m["skills"][&n]["sources"].as_array().is_some_and(|v|v.iter().any(|x|x==cli));
            skills.insert(n.clone(),json!({"name":n,"dir":src,"parentDir":dir,"preview":clip(t,2400),
                "inVault":dest.is_dir(),"hasSkillMd":body.is_some(),"linkedSource":linked,
                "isLinkedToVault":linked,"isForeignShared":linked&&!own,
                "displayName":if info.name.is_empty(){&n}else{&info.name},"description":clip(&info.description,260)}));
        }
    }
    data["skills"]=json!(skills.into_values().collect::<Vec<_>>());
    data["mcps"]=json!(p.servers.iter().map(|(n,cfg)|{
        let mut row=mcp::public(n,cfg,token);
        let source=&servers[n];
        row["inVault"]=json!(!source.is_null());
        row["isForeignShared"]=json!(!source.is_null()&&source["source"]!=cli);
        row["inVaultTargets"]=json!(source["targets"].as_array().cloned().unwrap_or_default());
        row["cliOnly"]=json!(n=="node_repl");
        row
    }).collect::<Vec<_>>());
    more::harness(root,cli,&p,&mut data,token)?;
    Ok(data)
}
mod more;
