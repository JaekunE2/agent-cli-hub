use super::*;
use transaction::File;
mod restore;
fn prefs(input:&V)->Result<V>{
    if !input.is_object(){return Err(INVALID)}
    let mut clean=crate::prefs::merge(&json!({}),input,0);
    let fields=clean.as_object_mut().ok_or(IO)?;
    fields.remove("updatedAt");
    fields.remove("layoutSavedAt");
    Ok(clean)
}
fn default_groups()->V{json!({"version":1,"groups":[],"assignments":{},"groupOrders":{}})}
fn size(data:&V)->Result<()>{
    if serde_json::to_vec(data).map_err(|_|IO)?.len()>MAX{return Err(LARGE)}
    Ok(())
}
pub(super) fn handle(h:&Hub,input:Option<V>)->Result<V>{
    let base=std::env::current_dir().map_err(|_|IO)?;
    let vault=snippets::vault()?;
    if let Some(b)=input{
        let v=b.get("bundle").unwrap_or(&b);
        if v["schema"]!=SCHEMA||!v["data"].is_object()||b.get("dryRun").is_some_and(|d|!d.is_boolean()){
            return Err(INVALID)
        }
        size(v)?;
        return restore::apply(h,&base,&vault,&v["data"],b["dryRun"]==true)
    }
    let ui=File::open(base.join(PREFS))?.json()?.unwrap_or_else(||json!({}));
    let groups=File::open(base.join(GROUPS))?.json()?.unwrap_or_else(default_groups);
    let data=json!({"ok":true,"schema":SCHEMA,"excludedSecrets":true,"exportedAt":crate::usage::millis(),
        "data":{"uiPrefs":prefs(&ui)?,"sessionGroups":groups::portable(&groups,Some(&base))?,
            "slashSnippets":prompts::export(&base,&vault)?,"playbooks":books::export(&vault)?}});
    size(&data)?;
    Ok(data)
}
