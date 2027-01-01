use super::*;
#[path="../../../../agy.rs"] mod agy;

pub(super) fn apply(cmd:&mut Command,target:&V)->Option<()>{
    let agent=target["agent"].as_str()?;
    let model=target["model"].as_str().unwrap_or("");
    let effort=target["effort"].as_str().unwrap_or("");
    if model.starts_with('-')||model.len()>120||
        !model.bytes().all(|b|b.is_ascii_alphanumeric()||b"._:/+-[]".contains(&b))||
        !matches!(effort,""|"minimal"|"low"|"medium"|"high"|"xhigh"|"ultra"|"max"){return None}
    if agent=="claude-api"{
        let key=std::env::var_os("ANTHROPIC_API_KEY").filter(|v|!v.is_empty())?;
        cmd.env_remove("CLAUDE_CODE_OAUTH_TOKEN").env("ANTHROPIC_API_KEY",key);
    }
    let (m,e)=if agent=="agy"{agy::resolve(model,effort)}else{(model.to_owned(),effort.to_owned())};
    if !m.is_empty(){cmd.args([if agent=="codex"{"-m"}else{"--model"},&m]);}
    if !e.is_empty(){
        if agent=="cursor"{return None}
        if agent=="codex"{cmd.arg("-c").arg(format!("model_reasoning_effort=\"{e}\""));}
        else{cmd.args(["--effort",&e]);}
    }
    if !crate::projects::settings::tier::supported(target){return None}
    if let Some(tier)=target["serviceTier"].as_str(){
        cmd.arg("-c").arg(format!("service_tier=\"{tier}\""));
    }
    Some(())
}
