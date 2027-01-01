use super::*;

// Only the already linked, enabled IDs of the selected CLI. No skill body or
// tool configuration is copied into a prompt.
pub(in crate::project_memory) fn relevant(s:&Store,query:&str,agent:&str,profile:Option<&Path>,token:&str)->Vec<String>{
    if !matches!(agent,"codex"|"claude"|"agy"){return vec![]}
    let task=turns::summary(query,token);
    let words=query::terms(&task);
    if words.is_empty(){return vec![]}
    let skill=learning::relevant(s,&task,agent,profile);
    let mut spec=json!({"meta":{"agent":agent}});
    if let Some(dir)=profile{
        let Some(path)=dir.to_str()else{return vec![]};
        if agent=="codex"{spec["env"]=json!({"CODEX_HOME":path})}
        if agent=="claude"{spec["env"]=json!({"CLAUDE_CONFIG_DIR":path})}
    }
    let ready=crate::snippets::project_vault(&spec,token).ok().flatten();
    let pairs=ready.as_ref().and_then(|v|v["applied"].as_array()).into_iter().flatten()
        .filter_map(|v|text(v).strip_prefix("skill:"))
        .filter(|id|!learning::generated(id)&&matches_id(id,&words,token))
        .map(|id|(id,id)).collect::<Vec<_>>();
    skill.into_iter().chain(omh::project_task_skills(&words.join(" "),&pairs)).take(5).collect()
}

fn matches_id(id:&str,words:&[String],token:&str)->bool{
    if !id.chars().all(|c|c.is_alphanumeric()||matches!(c,'-'|'_'|'.'))
        ||turns::summary(id,token)!=id{return false}
    let id=id.to_lowercase();
    words.iter().any(|w|w==&id||id.split(['-','_','.']).any(|part|part==w))
}

#[cfg(test)]
#[test]
fn capabilities_require_an_exact_safe_task_term(){
    let words=query::terms("build review 작업");
    assert!(matches_id("review-tool",&words,""));
    assert!(!matches_id("ui",&words,""));
    assert!(!matches_id("review-secret",&words,""));
    assert!(!matches_id("review-<rule>",&words,""));
}
