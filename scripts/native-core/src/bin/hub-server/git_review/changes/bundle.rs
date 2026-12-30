use super::*;

// Internal review input only. Read all selected paths together, with external diff disabled.
pub(in crate::git_review) fn bundle(root:&str,q:&V)->Result<V>{
    let mut args=vec!["diff","--no-ext-diff","--no-textconv","--no-color","--no-renames","--ignore-submodules=all"];
    if q["stagedOnly"]==true{args.push("--cached")}
    args.extend(["--name-only","-z"]);
    let names=git(root,&args)?;
    if names.is_empty(){return Err((StatusCode::BAD_REQUEST,"리뷰할 변경 사항이 없습니다."))}
    args.truncate(args.len()-2);
    args.push("--");
    let mut budget=16000;
    let mut excluded=false;
    for name in names.split_terminator('\0'){
        let units=name.encode_utf16().count()+4;
        if !valid_file(name)||!stats::allowed(name)||name.chars().any(char::is_control)||
            name.split('/').any(|n|matches!(n.to_ascii_lowercase().as_str(),".codex"|".claude"|".gnupg"|".kube"|".azure"))||
            units>budget{excluded=true;continue}
        args.push(name);
        budget-=units;
    }
    if budget==16000{return Err((StatusCode::FORBIDDEN,"검토할 수 있는 변경 파일이 없습니다."))}
    let diff=git(root,&args)?;
    if diff.trim().is_empty(){return Err(STALE)}
    Ok(json!({"diff":diff,"truncated":excluded}))
}
