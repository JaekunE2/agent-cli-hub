use super::*;
mod refs;
pub(super) fn read(d:&str,paired:bool)->Result<V>{
    let status=git(d,&["status","--porcelain=v2","-z","--branch","--untracked-files=normal"])?;
    let value=changes::status::parse(&status,paired)?;
    let head=text(&value["commits"][0]["hash"]);
    if !oid(head){return Err(INVALID_STATE)}
    let b=text(&value["branch"]);
    let branch=if b=="HEAD"{""}else{b};
    let dirty=status.split_terminator('\0').any(|line|!line.starts_with("# "));
    let unsafe_paths=status.to_ascii_lowercase().contains(".hub-worktrees")||
        ["staged","unstaged","untracked"].iter().flat_map(|k|rows(&value,k))
        .any(|r|!stats::allowed(text(&r["path"]))||!stats::allowed(text(&r["from"])));
    let gitdir=git(d,&["rev-parse","--absolute-git-dir"])?;
    let inside=|mark:&str|Path::new(gitdir.trim_end()).join(mark).exists();
    let rebase=inside("rebase-apply")||inside("rebase-merge");
    let occupied=["MERGE_HEAD","CHERRY_PICK_HEAD","REVERT_HEAD","BISECT_START"].iter().any(|k|inside(k));
    let conflicts=if status.split_terminator('\0').any(|r|r.starts_with("u ")){conflict::list(d)?}else{vec![]};
    let stash=git(d,&["stash","list","--format=%H%x09%s","-n","30"])?;
    let saves=stash.lines().filter_map(|row|{
        let (hash,label)=row.split_once('\t')?;
        oid(hash).then(||json!({"id":hash,"label":label}))
    }).collect::<Vec<_>>();
    let mut out=json!({"ok":true,"branch":branch,"head":head,"dirty":dirty,"rebase":rebase,
        "saves":saves,"conflicts":conflicts,"protected":unsafe_paths,"occupied":occupied});
    let refs=refs::list(d,&mut out,paired)?;
    let data=serde_json::to_vec(&(&out,d,refs,status)).map_err(|_|FAILED)?;
    out["stateKey"]=json!(crate::schedule::storage::digest(&data));
    Ok(out)
}
