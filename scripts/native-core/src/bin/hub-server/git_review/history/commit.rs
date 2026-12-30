use super::*;
pub(in crate::git_review) fn files(root:&str,s:&scope::Scope,q:&V)->Result<V>{
    let hash=text(&q["hash"]);
    if !oid(hash){return Err(INVALID)}
    let contains=format!("--contains={hash}");
    let refs=git(root,&["for-each-ref",&contains,"--count=1","--format=%(objectname)","refs/heads","refs/remotes"])?;
    if refs.trim().is_empty()&&git(root,&["merge-base","--is-ancestor",hash,"HEAD"]).is_err(){
        return Err(DENIED)
    }
    let lineage=git(root,&["rev-list","--parents","-n","1",hash,"--"])?;
    let mut ids=lineage.split_whitespace();
    if ids.next()!=Some(hash){return Err(INVALID)}
    let parent=ids.next();
    let mut args=vec!["diff-tree","--root","--no-commit-id","-r","--no-ext-diff","--no-textconv","--no-renames"];
    if let Some(base)=parent{args.push(base)}
    args.push(hash);
    let run=|tail:&[&str]|git(root,&[args.as_slice(),tail].concat());
    let names=run(&["--name-status","-z","--"])?;
    let mut parts=names.split_terminator('\0');
    let mut files=vec![];
    while let Some(status)=parts.next(){
        let path=parts.next().ok_or(FAILED)?;
        if valid_file(path){files.push(json!({"status":status,"path":path}))}
    }
    if let Some(file)=q.get("file"){
        let file=file.as_str().ok_or(INVALID)?;
        if !files.iter().any(|r|r["path"]==file){return Err(INVALID)}
        if s.remote&&!stats::allowed(file){return Err(DENIED)}
        let body=run(&["-p","--",file])?;
        let patch=body.chars().take(160000).collect::<String>();
        return Ok(json!({"ok":true,"patch":patch,"truncated":body.len()>patch.len()}))
    }
    if let Ok(counts)=run(&["--numstat","-z","--"]){stats::attach(&mut files,&counts)}
    Ok(json!({"ok":true,"files":files,"parent":parent}))
}
