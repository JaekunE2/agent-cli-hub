use super::*;
pub fn harness(root:&Path,cli:&str,p:&Profile,data:&mut V,token:&str)->R<()>{
    let blocks=regex::Regex::new("(?s)<!-- hub-vault:begin -->.*?<!-- hub-vault:end -->\\r?\\n?").map_err(|_|IO)?;
    let custom=blocks.replace_all(&p.harness_body,"");
    let t=custom.trim();
    let shared=text(&root.join("harness/shared.md"))?.unwrap_or_default();
    let prefix:String=t.chars().take(120).collect();
    data["harness"]=json!({"exists":p.harness.is_file(),"path":p.harness,
        "hasVaultBlock":blocks.is_match(&p.harness_body),"hasCustomContent":!t.is_empty(),
        "customContent":crate::redaction::clean(t,token).chars().take(4000).collect::<String>(),
        "customImported":shared.contains(&prefix)});
    let mut rules=vec![];
    if let Some(dir)=p.rules.as_ref(){
        for n in names(dir).unwrap_or_default().into_iter().filter(|n|rule(n)&&n!="hub-vault-harness.md"){
            let path=dir.join(&n);
            let Ok(Some(raw))=text(&path)else{continue};
            let name=format!("{cli}-{n}");
            rules.push(json!({"name":n,"vaultName":name,"path":path,"size":raw.len(),
                "preview":crate::redaction::clean(&raw,token).chars().take(1200).collect::<String>(),
                "inVault":root.join("harness/rules").join(&name).is_file()}))
        }
    }
    data["rules"]=json!(rules);
    Ok(())
}
