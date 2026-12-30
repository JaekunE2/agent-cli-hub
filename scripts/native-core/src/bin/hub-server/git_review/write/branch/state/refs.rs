use super::*;
pub(super) fn list(d:&str,out:&mut V,paired:bool)->Result<String>{
    let mut raw=git(d,&["for-each-ref","--format=%(refname)%09%(objectname)%09%(upstream:remotename)%09%(upstream:remoteref)%09%(symref)","refs/heads","refs/remotes"])?;
    let (mut local,mut remote,mut tracking,mut merged)=(vec![],vec![],vec![],vec![]);
    let names=git(d,&["remote"])?;
    let mut remotes=vec![];
    let mut urls=String::new();
    for n in names.lines().take(64){
        if let Some(url)=sync::address(d,n,paired){remotes.push(n);urls.push_str(&format!("{n}\0{url}\0"));}
    }
    for r in raw.lines(){
        let mut p=r.split('\t');
        let [Some(name),Some(_),Some(host),Some(dest),Some("")]=std::array::from_fn(|_|p.next())else{continue};
        if let Some(b)=name.strip_prefix("refs/heads/"){
            if out["branch"]==b&&remotes.contains(&host){
                if let Some(target)=dest.strip_prefix("refs/heads/"){out["pullFrom"]=json!([host,target])}
            }
            local.push(b);
        }else if let Some(b)=name.strip_prefix("refs/remotes/"){
            if b.split_once('/').is_some_and(|(a,_)|remotes.contains(&a)){tracking.push(b)}
            if let Some(t)=b.strip_prefix("origin/"){remote.push(t)}
        }
    }
    if local.iter().any(|n|n.starts_with("hub-task/")){
        for r in git(d,&["for-each-ref","--merged=HEAD","--format=%(refname:strip=2)%09%(objectname)%09%(worktreepath)","refs/heads/hub-task"])?.lines(){
            let mut p=r.split('\t');
            if let (Some(id),Some(tip),Some(""))=(p.next(),p.next(),p.next()){
                if oid(tip)&&out["branch"]!=id&&id.strip_prefix("hub-task/").is_some_and(|s|s.len()==8&&s.bytes().all(|b|b.is_ascii_hexdigit())){
                    merged.push(json!({"id":id,"tip":tip}));
                }
            }
        }
    }
    out["local"]=json!(local);out["remote"]=json!(remote);out["tracking"]=json!(tracking);
    out["remotes"]=json!(remotes);out["merged"]=json!(merged);
    raw.push_str(&urls);
    Ok(raw)
}
