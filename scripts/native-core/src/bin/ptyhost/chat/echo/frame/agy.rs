use super::*;

fn matches(label:&str,want:&str)->bool{
    let normalized=normalize(body(label));
    if normalized==want{return true}
    normalized.strip_suffix("...").or_else(||normalized.strip_suffix('…'))
        .is_some_and(|prefix|prefix.chars().count()>=12&&want.starts_with(prefix))
}
pub(super) fn observe(view:&mut Frame,rows:&[String],want:&str){
    static SEND:LazyLock<Regex>=LazyLock::new(||Regex::new(r"(?i)\(?alt\s*\+\s*m\s*(?:to\s*)?send(?:\s*immediately)?\)?\s*$").unwrap());
    let mut action=false;
    let mut newest=true;
    for line in rows.iter().rev().take(24).map(|s|s.trim()){
        let without=SEND.replace(line,"");
        if without.len()!=line.len(){action=true}
        let entry=without.strip_prefix('▸').or_else(||{
            let (key,v)=without.split_once(':')?;
            key.eq_ignore_ascii_case("queued").then_some(v)
        });
        if let Some(value)=entry{
            view.total+=1;
            let label=value.trim().trim_start_matches("/plan ");
            if matches(label,want){
                view.queued+=1;
                view.flush=newest&&action;
            }
            newest=false;
        }else if !newest&&!line.is_empty(){break}
    }
    view.flush&=view.total==1;
    if view.queued==0{
        let mut busy=false;
        for line in rows.iter().rev().take(14){
            if let Some(value)=prompt(line).filter(|s|!s.is_empty()){
                view.working=busy&&normalize(body(value))==want;
                break
            }
            let value=line.trim_start().to_ascii_lowercase();
            busy|=["thinking...","thinking…","running tool ","working...","generating…"].iter().any(|s|value.starts_with(s));
        }
        view.spinner=busy;
    }
}
