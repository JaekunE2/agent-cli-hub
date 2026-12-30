use super::*;
impl Ticket{
    pub(super) fn owned(&self)->Option<bool>{
        if !files::directory(&self.tree).ok()?{return None}
        let path=self.tree.to_str()?;
        Some(crate::git_review::worktrees(&self.root)?.iter().any(|t|
            text(&t["path"]).eq_ignore_ascii_case(path)&&t["head"]==self.base&&t["branch"]==self.branch&&
            ["isMain","locked","prunable","detached","bare"].iter().all(|k|t[*k]!=true)))
    }
    fn unused(&self,rows:&[V])->bool{
        let Some(tree)=self.tree.to_str()else{return false};
        let tree=PathBuf::from(tree.to_lowercase());
        !rows.iter().filter(|t|t["exited"].is_null()||t["hibernation"]==true).any(|row|{
            let Ok(dir)=files::absolute(text(&row["cwd"]))else{return true};
            Path::new(&dir.to_string_lossy().to_lowercase()).starts_with(&tree)
        })
    }
    fn clean(&self)->Option<()>{
        if !self.owned()?||!git(self.tree.to_str()?,&["status","--porcelain","-z","--ignored","-uall",
            "--ignore-submodules=none"])?.is_empty(){return None}
        Some(())
    }
    // Only an in-memory, never-started launch ticket can remove its own checkout.
    fn remove(&self,rows:&[V])->Option<()>{
        if !self.unused(rows){return None}
        self.clean()?;
        git(&self.root,&["worktree","remove",self.tree.to_str()?])?;
        if crate::git_review::worktrees(&self.root)?.iter().any(|t|t["branch"]==self.branch){return None}
        git(&self.root,&["update-ref","-d",&format!("refs/heads/{}",self.branch),&self.base])?;
        Some(())
    }
    pub(crate) async fn rollback(self,h:&Hub)->Option<()>{
        let (list,_)=h.host.display(&h.auth.token).await.ok()?;
        if !self.unused(&list){return None}
        let t=spawn_blocking(move||{self.clean()?;Some(self)}).await.ok()??;
        let (list,_)=h.host.display(&h.auth.token).await.ok()?;
        spawn_blocking(move||t.remove(&list)).await.ok()?
    }
}
