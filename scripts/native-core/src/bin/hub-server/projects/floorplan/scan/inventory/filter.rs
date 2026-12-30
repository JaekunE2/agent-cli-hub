use super::*;
use regex::RegexSet;
pub(in super::super) fn code(path:&str)->bool{
    path.rsplit('/').next()==Some("package.json")||matches!(path.rsplit_once('.').map(|v|v.1.to_ascii_lowercase()).as_deref(),
        Some("js"|"mjs"|"cjs"|"ts"|"tsx"|"jsx"|"vue"|"svelte"|"astro"|"py"|"go"|"rs"|"java"|"kt"|"cs"|
            "php"|"rb"|"swift"|"html"|"css"))
}
pub(in super::super) fn skip(name:&str)->bool{
    name.starts_with('.')&&name!=".github"&&name!=".gitignore"||matches!(name.to_ascii_lowercase().as_str(),
        "node_modules"|"dist"|"build"|"__pycache__"|"venv"|"env"|"target"|"coverage"|"out"|"tmp")
}
pub(super) fn ignore(dir:&Path,issues:&mut Vec<V>)->RegexSet{
    let file=files::read(&dir.join(".gitignore"),65536).ok().flatten().unwrap_or_default();
    let body=String::from_utf8_lossy(&file);
    let rules=body.lines().map(str::trim).filter(|l|!l.is_empty()&&l.len()<=256&&!l.starts_with(['#','!']))
        .take(256).map(|raw|{
            let prefix=if raw.starts_with('/')||raw.trim_end_matches('/').contains('/'){"^"}else{"(?:^|/)"};
            let pattern=regex::escape(raw.trim_matches('/')).replace(r"\*\*","\0")
                .replace(r"\*","[^/]*").replace('\0',".*").replace(r"\?","[^/]");
            format!("{prefix}{pattern}(?:/|$)")
        });
    let set=RegexSet::new(rules).unwrap_or_else(|_|RegexSet::empty());
    if [".env",".env.local"].iter().any(|f|!set.is_match(f)&&dir.join(f).symlink_metadata().is_ok()){
        health::add(issues,".gitignore",1,"critical","환경 설정 파일의 제외 규칙을 확인하세요.","환경 설정 파일을 Git에서 제외하세요.");
    }
    set
}
