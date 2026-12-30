use super::*;
pub fn read(root:&Path,token:&str)->R<V>{
    let (_,m)=object(root.join("manifest.json"))?;
    let (_,mcps)=object(root.join("mcp/servers.json"))?;
    let skill_dir=root.join("skills");
    let mut skills=vec![];
    for n in names(&skill_dir)?{
        let p=skill_dir.join(&n);
        if !files::directory(&p).unwrap_or(false){continue}
        let v=&m["skills"][&n];
        let info=frontmatter::info(&p.join("SKILL.md"));
        let has=info.is_some();
        let nested_count=if has{0}else{
            let mut left=512;
            let mut found=vec![];
            let _=check::snapshot::targets(&skill_dir,Path::new(&n),&mut left,&mut found);
            found.len()
        };
        let info=info.unwrap_or_default();
        skills.push(json!({"name":n,"path":p,"hasSkillMd":has,"nestedCount":nested_count,
            "displayName":if info.name.is_empty(){&n}else{&info.name},
            "description":crate::redaction::clean(&info.description,token),
            "enabled":v["enabled"]!=false,"targets":targets(v,true),
            "sources":v["sources"].as_array().cloned().unwrap_or_default(),
            "requiredMcps":v["requiredMcps"].as_array().cloned().unwrap_or_default()}));
    }
    let rules_dir=root.join("harness/rules");
    let mut rules=vec![];
    let mut total=0usize;
    for n in names(&rules_dir)?.into_iter().filter(|n|rule(n)){
        let Some(body)=text(&rules_dir.join(&n))? else{continue};
        total+=body.len();
        if total>8*1024*1024{return Err(IO)}
        let v=&m["rules"][&n];
        rules.push(json!({"name":n,"content":body,"size":body.len(),"enabled":v["enabled"]!=false,
            "targets":targets(v,false),"source":v["source"].as_str().unwrap_or("vault")}));
    }
    let servers:Vec<_>=mcps.as_object().ok_or(IO)?.iter().map(|(k,v)|{
        let mut row=mcp::public(k,v,token);
        if let Some(check)=mcp::probe::previous(root,k,v){row["check"]=check}
        row
    }).collect();
    let mut state=json!({"harnessPreview":true,"mcpCheckPreview":true,"vaultDir":root,"rulesDir":rules_dir,"autoLoad":m["autoLoad"]!=false,
        "clis":{},"skills":skills,"mcps":servers,"rules":rules,
        "sharedHarness":text(&root.join("harness/shared.md"))?.unwrap_or_default(),
        "lastGatherAt":m["lastGatherAt"].as_i64().unwrap_or(0),
        "lastSyncAt":m["lastSyncAt"].as_i64().unwrap_or(0),"lastSyncSummary":m["lastSyncSummary"]});
    for cli in CLIS{inspect::review(cli,&mut state,&mcps)?}
    Ok(state)
}
