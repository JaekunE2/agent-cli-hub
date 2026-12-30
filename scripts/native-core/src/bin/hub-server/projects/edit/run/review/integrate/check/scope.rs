use super::*;
pub(super) fn bound(p:&V,t:&V)->Option<String>{
    let sha=text(&t["mergeCommit"]);
    if !repository::commit(sha){return None}
    let dir=text(&p["cwd"]);
    let proof=&t["mergeTarget"];
    let (base,branch)=if proof.is_object(){
        if proof["commit"]!=sha||repository::verified(p,t,sha)?!=text(&proof["source"]){return None}
        (text(&proof["base"]),text(&proof["branch"]))
    }else{
        let b=&t["startBase"];
        if !text(&t["worktreePath"]).is_empty(){repository::verified(p,t,sha)?;}
        (text(&b["commit"]),text(&b["ref"]).strip_prefix("refs/heads/")?)
    };
    if branch.is_empty()||!repository::commit(base)||git(dir,&["merge-base",base,sha])?.trim()!=base{return None}
    if git(dir,&["merge-base",base,"HEAD"])?.trim()!=base{return None}
    Some(branch.to_owned())
}
