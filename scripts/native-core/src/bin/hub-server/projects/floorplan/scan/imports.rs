use super::*;
mod python;
static LOAD:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r#"(?i)(?:\b(?:require|import)\s*\(\s*|\b(?:from|import|@import)\s+|\b(?:src|href)\s*=\s*)['"]([^'"\s?#]{1,400})"#).unwrap());
static MOD:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\bmod\s+([a-zA-Z0-9_]+)\s*;").unwrap());
fn join(dir:&str,raw:&str)->Option<String>{
    let mut parts=dir.split('/').filter(|s|!s.is_empty()).collect::<Vec<_>>();
    for part in raw.split('/'){
        match part{""|"."=>{},".."=>{parts.pop()?;},p=>parts.push(p)}
    }
    Some(parts.join("/"))
}
pub(super) fn find(path:&str,body:&str,ids:&HashSet<&str>)->BTreeSet<String>{
    let mut out=BTreeSet::new();
    let dir=path.rsplit_once('/').map_or("",|v|v.0);
    if path.ends_with(".py"){
        python::scan(dir,body,ids,&mut out);
    }else if path.ends_with(".rs"){
        for m in MOD.captures_iter(body).take(450){
            let Some(base)=join(dir,&m[1])else{continue};
            let stem=path.trim_end_matches(".rs");
            for f in [format!("{base}.rs"),format!("{base}/mod.rs"),format!("{stem}/{}.rs",&m[1])]{
                if ids.contains(f.as_str()){out.insert(f);break}
            }
        }
    }else if !path.ends_with(".json"){
        for m in LOAD.captures_iter(body).take(900){
            let raw=&m[1];
            if !raw.starts_with('.')&&!path.ends_with(".html")&&!path.ends_with(".css"){continue}
            let Some(base)=join(if raw.starts_with('/'){""}else{dir},raw)else{continue};
            for ext in ["",".js",".mjs",".ts",".tsx",".jsx",".cjs",".vue",".css","/index.js","/index.ts"]{
                let item=format!("{base}{ext}");
                if ids.contains(item.as_str()){out.insert(item);break}
            }
        }
    }
    out.remove(path);
    out
}
