use super::*;
fn head(cwd:&str)->Option<String>{
    // Plain workspaces do not require a Git executable or a pair of Git processes.
    if files::absolute(cwd).ok()?.ancestors().all(|p|matches!(p.join(".git").try_exists(),Ok(false))){
        return Some(String::new())
    }
    let v=git_command(cwd)?.args(["rev-parse","--show-toplevel","HEAD","--symbolic-full-name","HEAD"])
        .env("LC_ALL","C").stderr(std::process::Stdio::piped()).output().ok()?;
    if v.status.success(){return Some(String::from_utf8(v.stdout).ok()?.trim().to_owned())}
    let msg=std::str::from_utf8(&v.stderr).ok()?;
    (v.status.code()==Some(128)&&["not a git repository","unknown revision","ambiguous argument 'HEAD'"]
        .iter().any(|s|msg.contains(s))).then(String::new)
}
pub(in crate::projects) fn capture(cwd:&str,tasks:&[V])->Option<V>{
    if !tasks.iter().any(|t|!rows(&t["writePaths"]).is_empty()){return Some(V::Null)}
    let root=files::absolute(cwd).ok()?.canonicalize().ok()?;
    let root=root.to_str()?.trim_start_matches(r"\\?\");
    let start=head(cwd)?;
    let mut hashes=vec![];
    for t in tasks{
        hashes.push(digest::inspect(cwd,rows(&t["writePaths"]))?);
    }
    (head(cwd)?==start).then(||json!({"root":root,"head":start,"files":hashes}))
}
pub(in crate::projects) fn decision(p:&V)->String{
    let raw=text(&p["decisions"]);
    if raw.is_empty(){return String::new()}
    crate::schedule::storage::digest(raw.as_bytes())[..10].to_owned()
}
pub(super) fn definition(t:&V)->String{
    let values=json!([t["title"],t["detail"],rows(&t["checks"]),rows(&t["writePaths"])]);
    URL_SAFE_NO_PAD.encode(Sha256::digest(values.to_string().as_bytes()))[..16].to_owned()
}
pub(in crate::projects) fn record(cwd:&str,plan:&V,tasks:&[V])->Option<V>{
    let prior=&plan["files"];
    let now=capture(cwd,tasks)?;
    if now.is_null(){return Some(json!([]))}
    if prior["root"]!=now["root"]||prior["head"]!=now["head"]{return None}
    let mut records=vec![];
    for (i,t) in tasks.iter().enumerate(){
        let j=rows(&plan["tasks"]).iter().position(|v|v["id"]==t["id"])?;
        let digest=now["files"].get(i)?;
        if *digest!=prior["files"][j]{return None}
        records.push(json!({"id":t["planTarget"].get("id").unwrap_or(&t["id"]),"digest":digest,"definition":definition(t)}))
    }
    Some(V::Array(records))
}
