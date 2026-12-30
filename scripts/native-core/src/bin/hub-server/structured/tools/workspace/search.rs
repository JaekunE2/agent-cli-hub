use super::*;
use crate::history::files::plain;
mod walk;

pub fn run(roots: &[String],name: &str,b: &V) -> Result<V> {
    let query = text(&b["query"]).trim();
    if name!="glob" && (query.is_empty() || query.chars().count()>160 || query.chars().any(char::is_control)) {
        return Err(INVALID)
    }
    let content = name=="search";
    let limit = if content {b["max_results"].as_u64().unwrap_or(30).min(30) as usize}
        else if name=="glob" {50} else {12};
    let filter = b.get(if name=="glob" {"pattern"} else {"glob"}).map(|v|glob::matcher(text(v))).transpose()?;
    let key = query.to_lowercase();
    let mut items = vec![];
    let mut budget = 8 * 1024 * 1024;
    let truncated = walk::visit(roots,text(&b["directory"]),|file,rel,len| {
        if filter.as_ref().is_some_and(|rule| !rule.is_match(&rel)) {return false}
        if !content {
            if rel.to_lowercase().contains(&key) {items.push(json!(rel))}
            return items.len()>=limit
        }
        if len>budget {return true}
        budget -= len;
        let Ok(Some(data)) = files::read(&file,1024*1024) else {return false};
        if data.contains(&0) {return false}
        let Ok(source) = std::str::from_utf8(&data) else {return false};
        for (i,line) in source.lines().enumerate() {
            if line.to_lowercase().contains(&key) {
                if items.len() >= limit {return true}
                items.push(json!({"file":rel,"line":i+1,"text":line.chars().take(260).collect::<String>()}));
            }
        }
        false
    })?;
    Ok(if content {json!({"matches":items,"truncated":truncated})} else {json!({"files":items})})
}
