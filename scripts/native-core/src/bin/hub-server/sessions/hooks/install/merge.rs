use super::*;
pub(super) fn into(settings:&mut V,cmd:&str,legacy:&str)->Result<bool>{
    let root=settings.as_object_mut().ok_or(CONFLICT)?;
    let hooks=root.entry("hooks").or_insert_with(||json!({})).as_object_mut().ok_or(CONFLICT)?;
    let mut changed=false;
    for name in ["PreToolUse","PostToolUse","PostToolUseFailure"]{
        let groups=hooks.entry(name).or_insert_with(||json!([])).as_array_mut().ok_or(CONFLICT)?;
        let mut exists=false;
        for group in groups.iter_mut(){
            if group["matcher"]!="*"&&!group["matcher"].is_null(){continue}
            if let Some(actions)=group.get_mut("hooks").and_then(V::as_array_mut){
                for action in actions{
                    if action["type"]!="command"{continue}
                    if !legacy.is_empty()&&action["command"]==legacy{
                        action["command"]=json!(cmd);
                        changed=true;
                    }
                    exists|=action["command"]==cmd;
                }
            }
        }
        if !exists{
            groups.push(json!({"matcher":"*","hooks":[{"type":"command","command":cmd,"timeout":3}]}));
            changed=true;
        }
    }
    Ok(changed)
}
#[test]
fn hooks_merge_preserves_user_commands(){
    let other=json!({"matcher":"Read","hooks":[{"type":"command","command":"my-hook-reporter.js"}]});
    let mut settings=json!({"theme":"light","hooks":{"PreToolUse":[other,{"matcher":"*","hooks":[{"type":"command","command":"legacy"}]}]}});
    assert!(into(&mut settings,"report","legacy").unwrap());
    assert!(!into(&mut settings,"report","legacy").unwrap());
    assert_eq!(settings["theme"],"light");
    assert_eq!(settings["hooks"]["PreToolUse"][0],other);
    assert_eq!(settings["hooks"]["PreToolUse"].as_array().unwrap().len(),2);
    assert_eq!(settings["hooks"]["PostToolUse"][0]["hooks"][0]["command"],"report");
    assert!(into(&mut json!({"hooks":false}),"report","legacy").is_err());
}
