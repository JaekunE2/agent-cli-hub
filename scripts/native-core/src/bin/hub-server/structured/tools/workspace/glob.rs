use super::*;

// Each wildcard is scoped to one path component. Whole "**" also accepts zero levels.
pub fn matcher(value: &str) -> Result<regex::Regex> {
    let pattern = value.replace('\\',"/");
    let pattern = pattern.strip_prefix("./").unwrap_or(&pattern);
    if pattern.chars().count()>160 || pattern.chars().any(char::is_control) ||
        pattern.contains([':', '[',']','{','}']) {return Err(INVALID)}
    let parts = pattern.split('/').collect::<Vec<_>>();
    let mut expr = if parts.len()==1 {"(?:^|/)".to_owned()} else {"^".to_owned()};
    for (i,part) in parts.iter().enumerate() {
        if matches!(*part,""|"..") {return Err(INVALID)}
        let last = i+1 == parts.len();
        if *part=="**" {
            expr.push_str(if last {".*"} else {"(?:[^/]+/)*"});
            continue
        }
        for c in part.chars() {
            match c {
                '*' => expr.push_str("[^/]*"),
                '?' => expr.push_str("[^/]"),
                _ => expr.push_str(&regex::escape(&c.to_string())),
            }
        }
        if !last {expr.push('/')}
    }
    expr.push('$');
    regex::RegexBuilder::new(&expr).case_insensitive(cfg!(windows)).size_limit(512*1024)
        .build().map_err(|_|INVALID)
}
