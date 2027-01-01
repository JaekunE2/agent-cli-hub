use super::*;
use crate::store::accounts::{display_name,remote_id};
#[cfg(test)] mod tests;

fn s(v:&V)->&str{v.as_str().unwrap_or_default().trim()}
fn stamp(v:&V)->Option<&str>{chrono::DateTime::parse_from_rfc3339(s(v)).ok().map(|_|s(v))}

pub(crate) fn plan(raw:&str)->&str{
    static PLANS:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||regex::Regex::new(
        r"(?i)^(?:(?:google(?: ai| one)?|gemini|claude|chatgpt|codex|cursor|antigravity) )?(?:free|plus|pro\+?|ultra|max(?: (?:5|20)x)?|team|business|enterprise|edu|go|standard|premium|trial|api(?: key| 키)?|oauth (?:token|토큰))$").unwrap());
    if PLANS.is_match(raw){raw}else{""}
}

pub(super) fn caption(t:&str)->bool{
    !t.is_empty()&&t.len()<=90&&t.chars().all(|c|c.is_alphanumeric()||" +.-()_%".contains(c))&&
        t.split_whitespace().all(|p|p.chars().count()<=20)&&crate::redaction::clean(t,"")==t
}

fn card(v:&V,i:usize)->Option<V>{
    let provider=s(&v["provider"]);
    let agent=match provider.to_ascii_lowercase().as_str(){
        "claude"|"anthropic"=>"claude","codex"|"chatgpt"|"openai"=>"codex",
        "gemini"|"antigravity"|"agy"=>"agy","cursor"=>"cursor","openai api"=>"openai-api",
        "meshy"=>"meshy",_=>return None
    };
    let email=s(&v["email"]);
    let mut id=s(&v["id"]).to_owned();
    if id=="agy-cli"&&email.contains('@'){id=format!("agyswap:{}",email.to_ascii_lowercase())}
    let raw=s(&v["label"]);
    let label=if !email.is_empty()&&default_label(raw){email}else{raw};
    let meters=v["meters"].as_array().into_iter().flatten().take(64).map(|m|{
        let title=s(&m["name"]);
        json!({"name":if caption(title){title}else{"한도"},
            "usedPercent":m["usedPercent"].as_f64().filter(|n|(0.0..=100.).contains(n)),
            "resetsAt":stamp(&m["resetsAt"])})
    }).collect::<Vec<_>>();
    Some(json!({"id":remote_id(agent,&id),"provider":provider,"label":display_name(label,&id,agent,i),
        "plan":plan(s(&v["plan"])),"ok":v["ok"]==true,"live":v["live"]==true,
        "fetchedAt":stamp(&v["fetchedAt"]),"meters":meters}))
}

pub(super) fn view(data:&V)->V{
    let rows=data["accounts"].as_array().into_iter().flatten().take(200).enumerate()
        .filter_map(|(i,v)|card(v,i)).collect::<Vec<_>>();
    json!({"remote":true,"available":data["available"]==true,"stale":data["stale"]==true,
        "generatedAt":stamp(&data["generatedAt"]),"accounts":rows})
}
