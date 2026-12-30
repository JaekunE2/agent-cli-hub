use super::*;
mod choice;
#[cfg(test)]mod tests;
pub(crate) use choice::keys;

pub(super) fn assess(lines:&[String])->(&'static str,bool,&'static str){
    let end=lines.iter().rposition(|s|!s.trim().is_empty()).map_or(0,|i|i+1);
    let lines=&lines[end.saturating_sub(20)..end];
    let (kind,once)=detect::read(lines);
    let content=||lines.iter().map(|s|s.trim_matches([' ','│','┃','║','╎']).trim()).rev();
    let composer_tail=content().take(6).any(|s|matches!(s,"›"|"❯"|">"));
    if kind.is_empty()&&composer_tail{return ("",false,"")}
    let Some(last)=content().next()else{return ("",false,"")};
    let has=|word:&str|content().any(|s|s.contains(word));
    let selected=content().any(|s|s.starts_with(['›','❯','>','▶']));
    let block=if composer_tail{
        if kind=="approval"{"permission"}else{""}
    }else if has("This conversation is open in another app")&&has("press R to continue"){
        "conversation-lock"
    }else if last.contains("enter copy & follow")&&last.ends_with("esc clear"){"copy-mode"}
    else if has("TERM is set to")&&last.contains("Continue anyway?"){"term-dumb"}
    else if content().any(|s|["Sign in with ChatGPT","Sign in with Google","Login with Google",
        "Select an authentication method"].iter().any(|v|s.starts_with(v))){"login"}
    else if selected&&(has("I trust this")||has("Trust this folder")||has("신뢰하시겠습니까")){"folder-trust"}
    else if kind=="approval"{"permission"}
    else if selected&&(has("Keep current model")||has("Update available")||has("Run without daemon this time")
        ||has("Choose the text style")||has("Bypass Permissions mode"))||last.starts_with("Press Enter to continue")
        ||last.to_ascii_lowercase().ends_with("[y/n]"){"confirmation"}
    else{""};
    if kind.is_empty()&&!block.is_empty(){("selection",false,block)}
    else{(kind,once&&matches!(block,""|"permission"),block)}
}
