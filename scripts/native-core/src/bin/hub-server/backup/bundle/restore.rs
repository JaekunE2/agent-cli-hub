use super::*;
fn rows<'a>(data:&'a V,key:&str)->Result<&'a[V]>{
    match data.get(key){None=>Ok(&[]),Some(v)=>v.as_array().map(Vec::as_slice).ok_or(INVALID)}
}
pub(super) fn apply(h:&Hub,base:&Path,vault:&Path,data:&V,dry:bool)->Result<V>{
    let mut changes=vec![];
    let (mut n_ui,mut n_groups)=(0,0);
    let mut notify=None;
    if let Some(input)=data.get("uiPrefs"){
        let patch=prefs(input)?;
        n_ui=patch.as_object().ok_or(INVALID)?.len();
        let file=File::open(base.join(PREFS))?;
        let old=file.json()?.unwrap_or_else(||json!({}));
        if !old.is_object(){return Err(IO)}
        let new=crate::prefs::merge(&old,&patch,crate::usage::millis());
        if old!=new{
            let bytes=serde_json::to_vec(&new).map_err(|_|IO)?;
            if bytes.len()>1024*1024{return Err(LARGE)}
            file.stage(&mut changes,bytes)?;
            notify=Some(new);
        }
    }
    if let Some(input)=data.get("sessionGroups"){
        let incoming=groups::portable(input,None)?;
        n_groups=rows(&incoming,"groups")?.len();
        let file=File::open(base.join(GROUPS))?;
        let old=file.json()?.unwrap_or_else(default_groups);
        let new=groups::merge(old,&incoming)?;
        file.stage(&mut changes,serde_json::to_vec(&new).map_err(|_|IO)?)?;
    }
    let snippets=rows(data,"slashSnippets")?;
    let playbooks=rows(data,"playbooks")?;
    prompts::import(base,vault,snippets,&mut changes)?;
    books::import(vault,playbooks,&mut changes)?;
    if !dry&&!changes.is_empty(){
        transaction::apply(&changes)?;
        crate::history::policy::invalidate(GROUPS);
        if let Some(prefs)=notify{
            crate::events::publish(&h.bus,"ui-prefs",&json!({"prefs":prefs}));
        }
        crate::events::publish(&h.bus,"overview",&json!({}));
    }
    Ok(json!({"ok":true,"dryRun":dry,"summary":{"uiPrefsKeys":n_ui,"groupsCount":n_groups,
        "snippetsCount":snippets.len(),"playbooksCount":playbooks.len()}}))
}
