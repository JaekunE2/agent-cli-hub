use super::*;
pub(in crate::git_review) fn diff(root:&str,s:&scope::Scope,q:&V)->Result<V>{
    let path=text(&q["file"]);
    if !valid_file(path){return Err(INVALID)}
    if s.remote&&!stats::allowed(path){return Err(DENIED)}
    let staged=q["staged"]=="1";
    let untracked=q["untracked"]=="1";
    let patch=if untracked{
        let list=git(root,&["ls-files","--others","--exclude-standard","-z","--",path])?;
        if staged||list.strip_suffix('\0')!=Some(path){return Err(STALE)}
        let bytes=stats::bytes(root,path)?;
        if bytes.contains(&0){"(바이너리 파일)".to_owned()}
        else{
            String::from_utf8_lossy(&bytes).lines().map(|l|format!("+{l}\n")).collect::<String>()
        }
    }else{
        if s.remote{
            let mut check=vec!["diff","--no-ext-diff","--no-textconv","--name-only","--no-renames","-z"];
            if staged{check.push("--cached")}
            check.extend(["--",path]);
            if git(root,&check)?.strip_suffix('\0')!=Some(path){return Err(STALE)}
        }
        let mut args=vec!["diff","--no-ext-diff","--no-textconv","--no-color","--no-renames","--default-prefix","--unified=3"];
        if staged{args.push("--cached")}
        args.extend(["--",path]);
        git(root,&args)?
    };
    let tag=crate::schedule::storage::digest(patch.as_bytes());
    let mut content=patch.chars().take(160000).collect::<String>();
    let truncated=content.len()<patch.len();
    if truncated{content.push_str("\n(일부만 표시)")}
    if content.is_empty(){content="(변경 내용 없음)".into()}
    Ok(json!({"ok":true,"file":path,"staged":staged,"untracked":untracked,
        "diff":content,"version":tag,"truncated":truncated}))
}
