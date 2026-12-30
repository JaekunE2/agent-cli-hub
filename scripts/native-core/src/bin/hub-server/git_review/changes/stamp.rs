use super::*;
use crate::schedule::storage::digest;
const MAX:usize=64*1024*1024;
fn seal(root:&str,row:&mut V,left:&mut usize,fresh:bool)->Option<String>{
    if row["protected"]==true{return None}
    let name=text(&row["path"]);
    let path=Path::new(root).join(name);
    let marker=if row["status"]=="D"{
        if !path.try_exists().is_ok_and(|yes|!yes){return None}
        String::from("deleted")
    }else{
        if !files::directory(path.parent()?).ok()?{return None}
        let bytes=files::read(&path,*left).ok()??;
        *left-=bytes.len();
        if fresh&&bytes.len()<=512*1024{
            if bytes.iter().take(8000).any(|b|*b==0){row["binary"]=json!(true)}
            else{
                let n=bytes.iter().filter(|b|**b==10).count()+usize::from(!bytes.is_empty()&&!bytes.ends_with(b"\n"));
                row["added"]=json!(n);
                row["removed"]=json!(0);
            }
        }
        digest(&bytes)
    };
    Some(digest(json!([row,marker]).to_string().as_bytes()))
}
// Bind a displayed snapshot to its session (or project), branch, HEAD and exact index blobs.
pub(super) fn apply(root:&str,s:&scope::Scope,info:&mut V,only:Option<&str>)->Result<()>{
    let can_commit=info["unsafeIndex"]!=true&&!info["staged"].as_array().ok_or(FAILED)?.iter().any(|v|v["protected"]==true);
    let key=json!([s.owner,s.rev,s.display,root,info["branch"],info["commits"],info["staged"],info["unsafeIndex"]]);
    let staged=digest(key.to_string().as_bytes());
    for row in info["staged"].as_array_mut().ok_or(FAILED)?{row.as_object_mut().ok_or(FAILED)?.remove("index");}
    let mut all=can_commit&&only.is_none();
    let mut left=MAX;
    let mut seen=0;
    let mut ids=vec![];
    for kind in ["unstaged","untracked"]{
        for item in info[kind].as_array_mut().ok_or(FAILED)?{
            if only.is_some_and(|file|file!=text(&item["path"])){continue}
            seen+=1;
            if seen<=512{
                if let Some(id)=seal(root,item,&mut left,kind=="untracked"){
                    item["seal"]=json!(id);
                    ids.push(id);
                    continue
                }
            }
            all=false;
        }
    }
    let full=all.then(||digest(json!([staged,ids]).to_string().as_bytes()));
    info["review"]=json!({"staged":staged,"all":full,"canCommit":can_commit});
    Ok(())
}
