use super::*;
use crate::git_review::forge_git as git;
fn spec(name:&str,token:&str)->bool{
    let lower=name.to_ascii_lowercase();
    name.len()<=512&&name.split('/').all(|n|scope::name(&json!(n)).is_ok())&&scope::public(name,token)&&
        !["private_key","private-key","privatekey","password","token","secret","credential"].iter().any(|k|lower.contains(k))&&
        matches!(lower.rsplit('.').next(),Some("graphql"|"proto"|"json"|"yaml"|"yml"|"xsd"|"ts"))
}
pub(super) fn receive(p:&V,b:&V,token:&str)->Result<V>{
    let from=s(&b["from"]);
    let file=s(&b["file"]);
    if !spec(file,token)||p["id"]==from||!rows(&p["linkedProjects"]).contains(&b["from"]){return Err(denied())}
    let src=existing(from).ok_or_else(stale)?;
    if src["archivedAt"].as_u64().unwrap_or(0)>0{return Err(stale())}
    let cwd=s(&src["cwd"]);
    let head=||git(cwd,&["rev-parse","--verify","HEAD^{commit}"]).map(|v|v.trim().to_owned());
    let sha=head().filter(|h|matches!(h.len(),40|64)&&h.bytes().all(|b|b.is_ascii_hexdigit())).ok_or_else(stale)?;
    let name=format!("{}-{}",&sha[..12],file.rsplit('/').next().unwrap());
    scope::name(&json!(name))?;
    let receipt=crate::schedule::storage::digest(json!([p["id"],from,sha,file,b["version"]]).to_string().as_bytes());
    let proof=json!({"receipt":receipt,"name":name,"commit":sha,"revision":p["revision"],"sourceRevision":src["revision"]});
    if b.get("accept").is_none(){return Ok(proof)}
    if b["receipt"]!=receipt||b["accept"]!=sha||proof["revision"]!=b["revision"]||proof["sourceRevision"]!=b["sourceRevision"]||
        b.get("name").is_some_and(|n|*n!=name){return Err(stale())}
    let data=blob::read(cwd,&sha,file,token)?;
    if head().as_ref()!=Some(&sha)||existing(from).as_ref()!=Some(&src)||existing(s(&p["id"])).as_ref()!=Some(p){
        return Err(stale())
    }
    let path=scope::dir(p,b,true)?.join(name);
    match files::read(&path,256*1024).map_err(|_|stale())?{
        Some(old) if old!=data.as_bytes()=>return Err(stale()),
        None=>files::create(&path,data.as_bytes()).map_err(|_|stale())?,
        _=>{}
    }
    Ok(proof)
}
mod blob;
