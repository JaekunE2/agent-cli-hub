use super::*;
pub(super) fn safe(name:&str)->bool{
    !name.is_empty()&&name.len()<512&&!name.chars().any(char::is_control)&&
        !name.contains(['\\',':','*','?','[',']','{','}'])&&
        name.split('/').all(|v|!v.is_empty()&&!v.starts_with('.')&&!v.ends_with([' ','.'])&&
            !matches!(v.to_ascii_lowercase().as_str(),"node_modules"|"target"|"__pycache__"|"dist"))&&
        crate::git_review::code_allowed(name)
}
pub(in crate::projects::compare) fn test(name:&str)->bool{
    let lower=name.to_ascii_lowercase();
    [".test.js",".test.mjs",".test.cjs"].iter().any(|s|lower.ends_with(s))&&safe(name)
}
pub(super) fn writable(scope:&Scope,name:&str)->bool{
    let n=name.to_ascii_lowercase();
    if !safe(name)||test(name)||n.contains(".spec.")||n.split('/').any(|s|
        matches!(s,"test"|"tests"|"__tests__"|"package.json"|"package-lock.json"|"yarn.lock"|"pnpm-lock.yaml")){return false}
    let Some((_,ext))=n.rsplit_once('.')else{return false};
    if !matches!(ext,"js"|"mjs"|"cjs"|"ts"|"tsx"|"jsx"|"html"|"css"|"vue"|"svelte"|"rs"|"py"|"md"|"txt"|"json"){return false}
    if !scope.chat.is_null(){return true}
    let paths=&scope.card["writePaths"];
    if paths.is_null(){return true}
    rows(paths).iter().filter_map(V::as_str).any(|p|{
        let normal=p.replace('\\',"/").to_ascii_lowercase();
        let val=normal.trim_end_matches('/');
        val=="."||safe(val)&&(n==val||n.strip_prefix(val).is_some_and(|s|s.starts_with('/')))
    })
}
