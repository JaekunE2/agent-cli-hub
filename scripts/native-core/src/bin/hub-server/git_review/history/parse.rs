use super::*;
fn ms(s:&str)->i64{s.parse::<i64>().unwrap_or(0).saturating_mul(1000)}
pub(super) fn branches(data:&str)->Vec<V>{
    data.lines().filter_map(|line|{
        let mut parts=line.splitn(6,'\0');
        let hash=parts.next()?;
        let id=parts.next()?;
        if !oid(hash)||!parts.next()?.is_empty(){return None}
        let remote=id.starts_with("refs/remotes/");
        let name=id.strip_prefix("refs/heads/").or_else(||id.strip_prefix("refs/remotes/"))?;
        let mut row=json!({"id":id,"hash":hash,"name":name,"remote":remote});
        if !remote&&name.strip_prefix("hub-task/").is_some_and(|s|s.len()==8&&s.bytes().all(|v|v.is_ascii_hexdigit())){
            row["attached"]=json!(parts.next()?=="1");
            row["ts"]=json!(ms(parts.next()?));
            row["subject"]=json!(parts.next()?.chars().take(240).collect::<String>());
        }
        Some(row)
    }).collect()
}
pub(super) fn commits(raw:&str,branches:&[V])->Result<Vec<V>>{
    let mut tips=HashMap::<&str,Vec<&str>>::new();
    for branch in branches{
        tips.entry(text(&branch["hash"])).or_default().push(text(&branch["name"]));
    }
    let mut iter=raw.split_terminator('\0');
    let mut out=vec![];
    while let Some(hash)=iter.next(){
        if !oid(hash){return Err(FAILED)}
        let mut next=||iter.next().ok_or(FAILED);
        let (short,parents,author,time,subject,body,decorations)=(next()?,next()?,next()?,next()?,next()?,next()?,next()?);
        let mut names=tips.get(hash).into_iter().flatten().map(|n|n.to_string()).collect::<Vec<_>>();
        let mut current=false;
        for d in decorations.split(", "){
            if d=="HEAD"||d.starts_with("HEAD -> "){current=true}
            if let Some(tag)=d.strip_prefix("tag: refs/tags/"){names.push(format!("태그 {tag}"))}
        }
        out.push(json!({"current":current,"hash":hash,"short":short,"parents":parents.split_whitespace().collect::<Vec<_>>(),
            "author":author,"ts":ms(time),"subject":subject,"body":body.trim().chars().take(4000).collect::<String>(),"refs":names}));
    }
    Ok(out)
}
