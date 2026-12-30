use super::*;
mod hunk;
mod matcher;
#[cfg(test)] mod tests;

fn header(line:&str)->Option<(bool,&str)>{
    line.strip_prefix("*** Add File: ").map(|s|(true,s))
        .or_else(||line.strip_prefix("*** Update File: ").map(|s|(false,s)))
}

// Convert in memory. Neither the preview nor the parser invokes Git.
pub(in crate::structured::tools) fn convert(patch:&str,mut file:impl FnMut(&str,bool)->Option<(String,String)>)->Option<String>{
    let mut lines=patch.trim_end().lines();
    if lines.next()?!="*** Begin Patch"||lines.next_back()? !="*** End Patch"{return None}
    let mut rest=lines.peekable();
    let mut out=vec![];
    let mut budget=4_000_000usize;
    let mut count=0;
    while let Some(line)=rest.next(){
        let (add,path)=header(line)?;
        count+=1;
        if count>32||path.is_empty()||path.contains(['{','}','"'])||path.contains(" => "){return None}
        let (rel,source)=file(path,add)?;
        budget=budget.checked_sub(source.len())?;
        let mut body=vec![];
        while rest.peek().is_some_and(|s|header(s).is_none()){body.push(rest.next()?)}
        out.push(format!("diff --git a/{rel} b/{rel}"));
        if add{
            if body.is_empty()||body.iter().any(|s|!s.starts_with('+')){return None}
            out.extend(["new file mode 100644".into(),"--- /dev/null".into(),format!("+++ b/{rel}"),
                format!("@@ -0,0 +1,{} @@",body.len())]);
            out.extend(body.into_iter().map(String::from));
        }else{
            out.extend([format!("--- a/{rel}"),format!("+++ b/{rel}")]);
            hunk::update(&mut out,body,&source,&mut budget)?;
        }
    }
    (!out.is_empty()).then(||out.join("\n")+"\n")
}

pub(super) fn preview(roots:&[String],patch:&str)->Option<String>{
    for root in roots{config::folder(&json!(root)).ok()?;}
    convert(patch,|path,add|{
        let (full,rel)=workspace::path::resolve(roots,path).ok()?;
        if add{
            return matches!(full.symlink_metadata(),Err(e) if e.kind()==std::io::ErrorKind::NotFound)
                .then_some((rel,String::new()))
        }
        let data=crate::library::files::read(&full,1024*1024).ok()??;
        if data.contains(&0){return None}
        Some((rel,String::from_utf8(data).ok()?))
    })
}
