use super::*;
mod walk;
fn rank(s:&str,needle:&str)->usize{
    let folded=s.to_lowercase();
    if let Some(pos)=folded.find(needle){return folded[..pos].chars().count()}
    let mut iter=folded.chars();
    let mut gaps=100;
    for c in needle.chars(){
        let Some(skip)=iter.position(|a|a==c)else{return usize::MAX};
        gaps+=skip;
    }
    gaps
}
pub(super) fn run(r:&Root,q:&V,find:bool)->Result<V>{
    let query=text(&q["q"]).trim();
    if find{
        let needle=query.to_lowercase().chars().take(160).collect::<String>();
        if let Some(v)=everything::files(r,&needle){return Ok(v)}
        let mut items=Vec::new();
        walk::visit(r,false,|f,m|{
            let name=f.rel.rsplit('/').next().unwrap_or("");
            let score=rank(name,&needle).min(rank(&f.rel,&needle).saturating_add(25));
            if score!=usize::MAX{
                let stamp=if needle.is_empty(){read::mtime(m)}else{0};
                items.push((score,std::cmp::Reverse(stamp),f.rel))
            }
            false
        });
        items.sort_unstable();
        let files:Vec<_>=items.into_iter().take(12).map(|v|v.2).collect();
        return Ok(json!({"ok":true,"files":files,"engine":"workspace"}))
    }
    if query.len()>2048{return Err(bad())}
    let pattern=if q["regex"]=="1"{query.into()}else{regex::escape(query)};
    let matcher=regex::RegexBuilder::new(&pattern).case_insensitive(q["cs"]!="1")
        .size_limit(1024*1024).build().map_err(|_|fail(Code::BAD_REQUEST,"정규식을 확인하세요."))?;
    let mut matches=Vec::new();
    let truncated=!query.is_empty()&&walk::visit(r,true,|f,_|{
        let Ok(Some(v))=files::read(&f.full,MIB/2)else{return false};
        let Ok(s)=std::str::from_utf8(&v)else{return false};
        if s.contains('\0'){return false}
        for (i,line) in s.lines().enumerate(){
            if matcher.is_match(line){
                if matches.len()>=80{return true}
                matches.push(json!({"file":f.rel,"line":i+1,"text":line.chars().take(260).collect::<String>()}));
            }
        }
        false
    });
    Ok(json!({"ok":true,"root":r.label,"query":query,"matches":matches,"truncated":truncated,"engine":"fs-scan"}))
}
