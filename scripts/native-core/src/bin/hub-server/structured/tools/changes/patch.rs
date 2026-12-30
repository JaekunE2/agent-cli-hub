use super::*;

mod header;
mod sections;
pub(super) use sections::{split,creates};
pub(super) use header::{normalize,path};

fn range(raw:&str)->Option<(usize,usize)>{
    let (at,n)=raw.split_once(',').unwrap_or((raw,"1"));
    let n=n.parse().ok()?;
    Some((at.parse::<usize>().ok()?.checked_sub(usize::from(n!=0))?,n))
}

pub(super) fn apply(patch:&str,name:&str,source:&str)->Option<String>{
    if path(patch)?!=name{return None}
    let converted;
    let patch=if patch.starts_with("*** Begin Patch"){
        converted=rejected::codex::convert(patch,|p,add|
            ((!add||source.is_empty())&&p==name).then(||(name.to_owned(),source.to_owned())))?;
        &converted
    }else{patch};
    let original:Vec<_>=source.split_inclusive('\n').collect();
    let mut lines=patch.split_inclusive('\n').peekable();
    if lines.peek()?.starts_with("diff --git "){
        if lines.next()?.trim_end_matches(['\r','\n'])!=format!("diff --git a/{name} b/{name}"){return None}
        if lines.peek()?.trim_end()=="new file mode 100644"{lines.next()?;}
        if lines.peek()?.starts_with("index "){lines.next()?;}
    }
    lines.next()?;
    lines.next()?;
    let mut out=Vec::new();
    let mut i=0;
    while let Some(header)=lines.next(){
        let (old,new)=header.strip_prefix("@@ -")?.split_once(" @@")?.0.split_once(" +")?;
        let (start,removed)=range(old)?;
        let (next,added)=range(new)?;
        out.extend_from_slice(original.get(i..start)?);
        if out.len()!=next{return None}
        i=start;
        while lines.peek().is_some_and(|l|!l.starts_with("@@ ")){
            let line=lines.next()?;
            let tag=*line.as_bytes().first()?;
            if !matches!(tag,b'+'|b'-'|b' '){return None}
            let value=if lines.next_if(|l|l.trim_end()=="\\ No newline at end of file").is_some(){
                line[1..].strip_suffix('\n')?
            }else{&line[1..]};
            if tag!=b'+'{
                if *original.get(i)?!=value{return None}
                i+=1
            }
            if tag!=b'-'{out.push(value)}
        }
        if i-start!=removed || out.len()-next!=added{return None}
    }
    out.extend_from_slice(original.get(i..)?);
    if out.iter().rev().skip(1).any(|s|!s.ends_with('\n')){return None}
    Some(out.concat())
}
