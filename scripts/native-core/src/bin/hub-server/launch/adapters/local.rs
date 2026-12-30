use super::*;
// Local descriptors are data only. They may label commands but cannot replace a built-in or execute code.
fn name(v:&V,len:usize)->Option<String>{
    let s=v.as_str()?.trim().to_ascii_lowercase();
    (!s.is_empty()&&s.len()<=len&&s.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-".contains(&c))).then_some(s)
}
fn label(v:&V,default:&str)->String{
    v.as_str().filter(|s|!s.trim().is_empty()&&!s.chars().any(char::is_control))
        .unwrap_or(default).chars().take(90).collect()
}
pub(super) fn parse(v:&V,list:&[V])->Option<V>{
    let id=name(&v["id"],32)?;
    if list.iter().any(|entry|entry["id"]==id){return None}
    let mut names=vec![];
    for value in v["commandNames"].as_array()?.iter().take(12){
        let cmd=value.as_str()?.to_ascii_lowercase();
        let stem=cmd.strip_suffix(".exe").or_else(||cmd.strip_suffix(".cmd")).unwrap_or(&cmd);
        name(&json!(stem),64)?;
        if cmd.trim()!=cmd||list.iter().any(|a|a["commandNames"].as_array().is_some_and(|n|n.contains(&json!(cmd)))){return None}
        names.push(cmd)
    }
    if names.is_empty(){return None}
    let label_text=label(&v["label"],&id);
    let short=label(&v["shortLabel"],&label_text);
    let mut caps=json!({});
    for k in ["resume","fork","modelFlag","effortFlag","skipPermissions","bracketedPaste","usageQuota"]{
        caps[k]=json!(v["capabilities"][k].as_bool().unwrap_or(k=="bracketedPaste"))
    }
    Some(json!({"id":id,"label":label_text,"shortLabel":short,"commandNames":names,"builtin":false,"capabilities":caps}))
}
pub(super) fn load()->Option<V>{
    let mut list=builtin();
    let mut loaded=Vec::new();
    let dir=std::env::current_dir().ok()?.join("local").join("adapters");
    let mut skipped=0;
    if files::directory(dir.parent()?).ok()?&&files::directory(&dir).ok()?{
        let mut items=std::fs::read_dir(dir).ok()?.take(129).collect::<Result<Vec<_>,_>>().ok()?;
        if items.len()>128{return None}
        items.sort_by_key(|f|f.file_name());
        for f in items{
            let p=f.path();
            if p.extension().is_none_or(|e|e!="json"){skipped+=1;continue}
            let Some(row)=files::read(&p,16384).ok().flatten().and_then(|b|serde_json::from_slice(&b).ok())
                .and_then(|v|parse(&v,&list))else{skipped+=1;continue};
            loaded.push(row["id"].clone());list.push(row)
        }
    }
    Some(json!({"ok":true,"loaded":loaded,"adapters":list,"skipped":skipped}))
}

