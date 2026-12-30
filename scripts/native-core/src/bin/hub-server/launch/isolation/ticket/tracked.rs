use super::*;
impl Ticket{
    // 'stash create' snapshots tracked changes without pushing, clearing or moving the user's stash.
    pub(super) fn copy_tracked(&self)->Option<()>{
        let raw=git(&self.root,&["stash","create"])?;
        let id=raw.trim();
        if id.is_empty(){return Some(())}
        if !matches!(id.len(),40|64)||!id.bytes().all(|b|b.is_ascii_hexdigit())||
            git(&self.root,&["rev-parse","--verify",&format!("{id}^1")])?.trim()!=self.base{return None}
        git(self.tree.to_str()?,&["stash","apply",id])?;
        Some(())
    }
}
