use super::*;
static IMPORT:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?m)^[ \t]*(?:from[ \t]+([\w.]+)[ \t]+)?import[ \t]+(?:\(([^)]*)\)|([^\r\n#;]+))").unwrap());
fn lookup(root:&str,name:&str,ids:&HashSet<&str>)->Option<String>{
    let base=join(root,&name.replace('.',"/"))?;
    [format!("{base}/__init__.py"),format!("{base}.py")].into_iter().find(|f|ids.contains(f.as_str()))
}
pub(super) fn scan(dir:&str,body:&str,ids:&HashSet<&str>,out:&mut BTreeSet<String>){
    for m in IMPORT.captures_iter(body).take(450){
        let raw=m.get(1).map_or("",|m|m.as_str());
        let module=raw.trim_start_matches('.');
        let dots=raw.len()-module.len();
        if dots>8||module.len()>400{continue}
        let names=m.get(2).or_else(||m.get(3)).unwrap().as_str().lines()
            .flat_map(|line|line.split('#').next().unwrap().split(',')).filter_map(|s|s.split_whitespace().next())
            .filter(|v|v.len()<=400).take(80).collect::<Vec<_>>();
        if raw.is_empty(){
            for name in names{
                if let Some(hit)=["","src",dir].into_iter().find_map(|root|lookup(root,name,ids)){out.insert(hit);}
            }
            continue
        }
        let roots=if dots>0{join(dir,&"../".repeat(dots-1)).into_iter().collect()}
            else{vec!["".into(),"src".into(),dir.to_owned()]};
        for root in roots{
            let parent=if module.is_empty(){None}else{lookup(&root,module,ids)};
            let children=parent.as_ref().is_none_or(|f|f.ends_with("/__init__.py"));
            let mut hit=parent.is_some();
            if let Some(p)=parent{out.insert(p);}
            if children{
                for name in &names{
                    let key=if module.is_empty(){name.to_string()}else{format!("{module}.{name}")};
                    if let Some(f)=lookup(&root,&key,ids){out.insert(f);hit=true}
                }
            }
            if hit{break}
        }
    }
}
