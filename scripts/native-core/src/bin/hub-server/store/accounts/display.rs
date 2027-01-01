use super::*;

pub(crate) fn remote_id(agent:&str,id:&str)->String{
    let hash=crate::schedule::storage::digest(format!("{agent}\0{id}").as_bytes());
    format!("acct-{}",&hash[..24])
}

pub(crate) fn display_name(raw:&str,id:&str,agent:&str,index:usize)->String{
    let text=raw.trim();
    let name=if text.contains('@'){
        text.split_once(" (").or_else(||text.split_once(" <")).map(|v|v.0)
            .unwrap_or_else(||text.split('@').next().unwrap_or("")).trim()
    }else{text};
    static OPAQUE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||regex::Regex::new(
        r"(?i)(?:^|\s)(?:sk-|AIza|ya29\.|eyJ|Bearer\s|__cli__|acct-|oauth[:_]|api[_-]?key[:_])|^(?:(?:codex|claude|chatgpt|gemini|agy|account|acc)[._:-])?(?:[a-f\d-]{8,}|[a-z\d_+.-]{24,}|auto|default|agy-cli)$").unwrap());
    if !name.is_empty()&&name.chars().count()<=96&&!name.contains(['@','\\','/',':'])&&
        !name.chars().any(char::is_control)&&!OPAQUE.is_match(name)&&crate::redaction::clean(name,"")==name{
        return name.to_owned()
    }
    if id.contains('@')&&id!=raw&&!id.starts_with("agyswap:"){
        return display_name(id,"",agent,index)
    }
    let product=match agent{"codex"=>"Codex","claude"=>"Claude","agy"=>"Gemini","cursor"=>"Cursor",_=>"AI"};
    format!("{product} 계정 {}",index+1)
}

// Ordinary registry keys are part of the launch protocol. Mask e-mail keys on the relay.
pub(crate) fn public_id(agent:&str,id:&str)->String{
    if id.contains('@')||id.starts_with("acct-"){remote_id(agent,id)}else{id.to_owned()}
}

pub(crate) fn resolve(agent:&str,id:&str)->Option<String>{
    if !id.starts_with("acct-"){return Some(id.into())}
    let list=choices(agent).ok()?;
    let mut found=list.iter().filter_map(|r|r["id"].as_str())
        .filter(|key|public_id(agent,key)==id);
    let key=found.next()?;
    found.next().is_none().then(||key.to_owned())
}
