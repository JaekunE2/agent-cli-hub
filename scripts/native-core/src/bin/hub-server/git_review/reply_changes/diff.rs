use super::*;
pub(super) fn read(cwd:&str,a:&str,b:&str)->Result<V>{
    let base=["diff","--no-ext-diff","--no-textconv","--no-color","--relative","--no-renames","--ignore-submodules=all"];
    let mut query=base.to_vec();
    query.extend(["--name-only","-z",a,b,"--","."]);
    let raw=git(cwd,&query)?;
    let mut files=vec![];
    let mut size=0;
    let mut truncated=false;
    for name in raw.split_terminator('\0'){
        if !valid_file(name)||!stats::allowed(name)||name.chars().any(char::is_control){continue}
        size+=name.len()+3;
        if size>12000||files.len()>=200{truncated=true;break}
        files.push(name)
    }
    let mut diff=String::new();
    if !files.is_empty(){
        let mut cmd=base.to_vec();
        cmd.extend(["--default-prefix","--unified=3",a,b,"--"]);
        cmd.extend(files.iter().copied());
        let patch=git(cwd,&cmd)?;
        diff=patch.chars().take(160000).collect();
        truncated|=diff.len()<patch.len();
    }
    Ok(json!({"state":"available","files":files,"diff":diff,"truncated":truncated}))
}
