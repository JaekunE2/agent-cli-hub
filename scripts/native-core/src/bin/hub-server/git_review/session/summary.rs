use super::*;
pub(super) fn read(dir:&str,details:bool)->Result<V>{
    let Ok(r)=root(dir)else{return Ok(json!({"ok":true,"isGit":false}))};
    let lines=git(&r,&["status","--porcelain","--ignore-submodules=dirty"])?;
    let counts=git(&r,&["diff","--numstat","--no-ext-diff","--no-textconv","HEAD","--"]).unwrap_or_default();
    let mut added=0u64;
    let mut removed=0u64;
    for line in counts.lines(){
        let mut parts=line.split('\t');
        let mut n=||parts.next().and_then(|v|v.parse::<u64>().ok()).unwrap_or(0);
        added+=n();removed+=n();
    }
    let mut result=json!({"ok":true,"isGit":true,"repoRoot":r,"filesCount":lines.lines().count(),"insertions":added,"deletions":removed});
    if details{
        result["statusLines"]=json!(lines.lines().take(80).collect::<Vec<_>>());
        let diff=git(&r,&["diff","--no-ext-diff","--no-textconv","--no-color","HEAD","--"]).unwrap_or_default();
        result["diffText"]=json!(diff.chars().take(40000).collect::<String>());
    }
    Ok(result)
}
