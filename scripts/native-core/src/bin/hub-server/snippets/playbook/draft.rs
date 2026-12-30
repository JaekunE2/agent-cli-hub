use super::*;
static HOME:LazyLock<Regex>=LazyLock::new(||Regex::new(r"(?i)(?:[a-z]:[\\/]users|/users|/home)[\\/][^\\/\s]+").unwrap());
static PATH:LazyLock<Regex>=LazyLock::new(||Regex::new(r#"(?:^|[\s\(\x60'"])([A-Za-z0-9_.-]+(?:[/\\][A-Za-z0-9_.-]+)+\.[A-Za-z0-9]{1,8})\b"#).unwrap());
static SLUG:LazyLock<Regex>=LazyLock::new(||Regex::new("[^a-z0-9]+").unwrap());
fn clean(raw:&str,token:&str,max:usize)->String{
    let masked=crate::redaction::clean(raw,token);
    HOME.replace_all(&masked,"~").split_whitespace().collect::<Vec<_>>().join(" ").chars().take(max).collect()
}
pub fn format(b:&V,source:&V,token:&str)->Result<V,Fail>{
    if !b.is_object(){return Err(BAD)}
    let raw=[text(b,"name"),text(source,"title"),"session-playbook"].into_iter().find(|s|!s.is_empty()).ok_or(BAD)?;
    let title=clean(raw,token,80);
    let slug:String=SLUG.replace_all(&title.to_ascii_lowercase(),"-").trim_matches('-').chars().take(48).collect();
    let slug=if slug.len()<2{"session-playbook"}else{slug.trim_end_matches('-')};
    let d=clean(text(b,"description"),token,240);
    let desc=if d.is_empty(){format!("{title} 작업의 재사용 가능한 절차 플레이북")}else{d};
    let mut actions=vec![];
    let mut refs=vec![];
    let mut answer=String::new();
    let items:Vec<_>=source["messages"].as_array().into_iter().flatten().rev().filter(|m|{
        !text(m,"text").is_empty() && m["secret"]!=true && m["isSecret"]!=true && m["hidden"]!=true &&
            matches!(text(m,"role").to_ascii_lowercase().as_str(),"user"|"assistant"|"system")
    }).take(200).collect();
    for m in items.into_iter().rev(){
        let value=clean(text(m,"text"),token,24000);
        match text(m,"role").to_ascii_lowercase().as_str(){
            "user" if actions.len()<12=>actions.push(value.chars().take(200).collect::<String>()),
            "assistant"=>answer=value.chars().take(320).collect(),
            _=>()
        }
        for row in PATH.captures_iter(&value){
            if refs.len()>=16{break}
            let path=row[1].replace('\\',"/");
            if !path.contains("..")&&!refs.contains(&path){refs.push(path)}
        }
    }
    Ok(content::make(slug,&title,&desc,&actions,&refs,&answer))
}
mod content;
