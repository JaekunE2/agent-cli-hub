use super::*;
pub(in super::super) struct Change{pub path:PathBuf,pub before:Option<String>,pub after:String}
impl Change{
    pub(in super::super) fn changed(&self)->bool{
        self.before.as_deref().unwrap_or_default()!=self.after
    }
}

pub(in super::super) fn make(cli:&str,expected:&str)->R<(Vec<Change>,&'static str)>{
    let p=inspect::Profile::load(cli)?;
    let before=text(&p.harness)?;
    let raw=before.as_deref().unwrap_or_default();
    let (after,mut action)=block::render(raw,expected)?;
    let mut extra=None;
    if cli=="agy"{
        let path=p.rules.ok_or(IO)?.join("hub-vault-harness.md");
        let existing=text(&path)?;
        let old=existing.as_deref().unwrap_or_default();
        let previous=raw.split_once(profile::BEGIN).and_then(|(_,s)|s.split_once(profile::END))
            .map(|(s,_)|s.trim()).unwrap_or("");
        // An unmarked rule file may have been edited by hand. Only mirror a
        // known managed rule or a new file, never replace a user's rule.
        if !old.trim().is_empty()&&old.trim()!=previous&&old.trim()!=expected{return Err(STALE)}
        let current=old.trim()==expected;
        let body=if current{old.to_owned()}else if expected.is_empty(){String::new()}
            else{format!("{expected}\n")};
        if !current&&action=="keep"{action="mirror"}
        extra=Some(Change{path,before:existing,after:body});
    }
    if after.len()>1048576{return Err(BAD)}
    let mut list=vec![Change{path:p.harness,before,after}];
    list.extend(extra);
    Ok((list,action))
}
