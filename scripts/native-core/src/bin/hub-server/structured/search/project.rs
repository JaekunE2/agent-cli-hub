use super::*;

// The normal search accepts a cwd substring. Project memory must match a whole folder.
pub(crate) fn visit(rules:&policy::Policy,archived:&HashSet<String>,token:&str,end:Instant,
    allowed:impl Fn(&str,&str)->bool,mut session:impl FnMut(&str),
    mut take:impl FnMut(&str,&str,usize,u64,bool,&str))->Option<bool>{
    let filter=Filter::parse(&Params::new()).ok()?;
    let mut partial=false;
    let mut remaining=2048usize;
    for src in sources::collect(rules,archived,&filter).ok()?{
        if Instant::now()>=end||remaining==0{return Some(true)}
        if src.agent=="structured"{
            let Some(cwd)=crate::structured::directory(&src.id)else{continue};
            if !allowed(&src.id,text(&cwd)){continue}
        }else{
            let Some(meta)=catalog::preview(&src)else{continue};
            if meta.auto||!allowed(&src.id,&meta.cwd){continue}
        }
        let Some(doc)=index::scoped(&src,token,end)else{continue};
        if doc.info.auto||!allowed(&src.id,&doc.info.cwd){continue}
        session(&src.id);
        partial|=doc.truncated||!doc.complete;
        for row in doc.items.iter().rev(){
            if remaining==0||Instant::now()>=end{return Some(true)}
            let edit=&rules.branches["msgEdits"][&src.id][row.i.to_string()]["text"];
            let value=edit.as_str().unwrap_or(&row.body);
            take(&src.id,&doc.agent,row.i,row.ts,row.user,value);
            remaining-=1;
        }
    }
    Some(partial)
}
